import Foundation
import Combine
import Security

struct DeskBusiness: Codable, Identifiable {
    let id, name, art, state, version: String
    let expiresAt: Date
    let allowAssist: Bool?
}
struct DeskTicket: Codable, Identifiable {
    let id, login, purpose, version: String
    let expired: Bool?
    let profile: SetupProfile
    let ends: Date
}
struct DeskDraft: Codable {
    let profile: SetupProfile
    let version: String
    let updated: Date
}

// Private replies are decoded separately from the public stand feed. Only
// the session goes into Keychain. No password, PIN, handoff, recovery code,
// transaction history or unreleased listing is ever written to preferences.
struct DeskSnapshot: Decodable {
    let login, role: String
    let practice: Bool
    let hasSponsor: Bool?
    let allowAssist: Bool?
    let pending: [DeskTicket]?
    let businesses: [DeskBusiness]?
    let draft: DeskDraft?
    let token, pin, version, id, purpose, state, recovery: String?
    let ends, expiresAt, verifiedAt: Date?
    let profile: SetupProfile?
    let stand: Stand?
    let book: SalesBook?
    let week: SalesWeek?
    let channels: OrderChannels?

    static func decode(_ raw: [String:Any]) throws -> DeskSnapshot {
        var json = raw
        if json["login"] == nil { json["login"] = "" }
        if json["role"] == nil { json["role"] = "" }
        if json["practice"] == nil { json["practice"] = false }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { input in
            let source = try input.singleValueContainer()
            let value = try source.decode(String.self)
            let fractional = ISO8601DateFormatter()
            fractional.formatOptions = [.withInternetDateTime,.withFractionalSeconds]
            if let date = fractional.date(from:value) { return date }
            if let date = ISO8601DateFormatter().date(from: value) { return date }
            throw DecodingError.dataCorruptedError(in: source, debugDescription: "Invalid time")
        }
        return try decoder.decode(DeskSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    }
}

struct DeskFailure: LocalizedError {
    let code: String
    let en: Bool

    var errorDescription: String? {
        switch code {
        case "credentials": return en ? "Check your username, password or recovery code." : "Revisa tu usuario, contraseña o código de recuperación."
        case "current_password": return en ? "Check your own current password." : "Revisa tu propia contraseña actual."
        case "session": return en ? "Sign in again to continue." : "Vuelve a entrar para continuar."
        case "expired": return en ? "This code was used or expired. If you already activated, sign in." : "Este código venció o ya se utilizó. Si ya lo activaste, inicia sesión."
        case "changed": return en ? "This changed on another device. Refresh and review the latest version." : "Hubo un cambio en otro dispositivo. Actualiza y revisa la última versión."
        case "exists", "pending": return en ? "This listing already exists. Refresh your dashboard." : "Ya existe una ficha. Actualiza tu panel."
        case "consent": return en ? "Confirm permission before continuing." : "Confirma la autorización para continuar."
        case "password": return en ? "Choose a different password. Try four words and at least 12 characters." : "Elige otra contraseña. Prueba con cuatro palabras y al menos 12 caracteres."
        case "mismatch": return en ? "The passwords don’t match." : "Las contraseñas no coinciden."
        case "code": return en ? "Enter the 40 characters of your private code." : "Escribe los 40 caracteres de tu código privado."
        case "invalid_profile": return en ? "Check the listing, menu, phone and map link." : "Revisa los datos, el menú, el teléfono y el mapa."
        case "invalid", "too_large": return en ? "Check the details before trying again." : "Revisa los datos antes de intentar de nuevo."
        case "limit": return en ? "Too many attempts. Please try again in a few minutes." : "Demasiados intentos. Vuelve en unos minutos."
        case "forbidden": return en ? "Your account doesn't have permission to do that." : "Esta cuenta no tiene ese permiso."
        case "close_shift": return en ? "Close this full shift and start a new one." : "Cierra este turno lleno y abre uno nuevo."
        case "keychain": return en ? "Unlock this iPhone, then try signing in again." : "Desbloquea el iPhone y vuelve a entrar."
        default: return en ? "We couldn’t confirm. Check your connection and refresh before retrying." : "No se pudo confirmar. Revisa la conexión y actualiza antes de repetir."
        }
    }
}

enum DeskKey {
    private static var key: [String:Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "io.github.iharc-jordan.holalocal.desk",
         kSecAttrAccount as String: "account-v1",
         kSecAttrSynchronizable as String: false]
    }
    static func get() -> String? {
        var query = key
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var value: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&value) == errSecSuccess,
              let bytes = value as? Data else { return nil }
        return String(data:bytes,encoding:.utf8)
    }
    static func set(_ token: String) -> Bool {
        let values: [String:Any] = [
            kSecValueData as String: Data(token.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(key as CFDictionary,values as CFDictionary)
        if status == errSecItemNotFound {
            return SecItemAdd(key.merging(values){ _,new in new } as CFDictionary,nil) == errSecSuccess
        }
        return status == errSecSuccess
    }
    static func clear() { SecItemDelete(key as CFDictionary) }
}

private final class DeskNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        // Never let an authentication request follow a redirect to another host.
        completionHandler(nil)
    }
}

@MainActor
final class DeskService: ObservableObject {
    @Published var account: DeskSnapshot?
    @Published var needsLogin = false
    private var memory: String?
    private static let network: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.urlCredentialStorage = nil
        configuration.timeoutIntervalForRequest = 26
        return URLSession(configuration: configuration, delegate: DeskNoRedirect(), delegateQueue: nil)
    }()

    #if DEBUG && targetEnvironment(simulator)
    private var example = DeskSimulation()
    #endif

    var hasSession: Bool {
        #if DEBUG && targetEnvironment(simulator)
        if example.enabled { return example.signedIn }
        #endif
        return memory != nil || DeskKey.get() != nil
    }

    func forget() {
        #if DEBUG && targetEnvironment(simulator)
        if example.enabled { example.signedIn = false; account = nil; return }
        #endif
        DeskKey.clear()
        memory = nil
        account = nil
    }

    func request(_ body: [String:Any], market: MarketStore) async throws -> DeskSnapshot {
        let en = market.en
        func failed(_ code: String) -> DeskFailure { DeskFailure(code: code, en: en) }
        let action = body["action"] as? String ?? ""
        #if DEBUG && targetEnvironment(simulator)
        if example.enabled { return try example.request(body, market: market) }
        #endif
        guard market.config.endpoint.scheme == "https" else { throw failed("unavailable") }
        let url = market.config.endpoint.appendingPathComponent("functions/v1/market-desk")
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(market.config.publishableKey, forHTTPHeaderField: "apikey")
        let session = memory ?? DeskKey.get()
        if let session { request.setValue(session,forHTTPHeaderField:"x-hola-session") }
        guard JSONSerialization.isValidJSONObject(body) else { throw failed("invalid") }
        request.httpBody = try JSONSerialization.data(withJSONObject:body)
        do {
            let (data,response) = try await Self.network.data(for:request)
            guard let http = response as? HTTPURLResponse, http.url == url,
                  let json = try JSONSerialization.jsonObject(with:data) as? [String:Any] else { throw failed("unavailable") }
            guard http.statusCode == 200 else {
                let code = json["error"] as? String ?? "unavailable"
                if code == "credentials" && (action == "assist" || action == "assistance") {
                    throw failed("current_password")
                }
                if code == "session" && session == (memory ?? DeskKey.get()) {
                    forget()
                    needsLogin = true
                }
                throw failed(code)
            }
            let decoded = try DeskSnapshot.decode(json)
            if let issued = json["_session"] as? String {
                guard issued.range(of: #"^[a-f0-9]{64}$"#,options:.regularExpression) != nil else { throw failed("session") }
                memory = issued
                // A failed Keychain write must not prevent a new owner seeing
                // the single-use recovery code from this response.
                if (body["remember"] as? Bool) != true || !DeskKey.set(issued) { DeskKey.clear() }
                needsLogin = false
            }
            if json["_clear"] as? Bool == true { forget() }
            if ["save","price","hours","withdraw","status","channels","delete","hide"].contains(action) {
                Task { await market.refresh(force:true) }
            }
            return decoded
        } catch let error as DeskFailure { throw error }
        catch { throw failed("unavailable") }
    }
}
