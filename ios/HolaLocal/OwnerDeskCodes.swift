import SwiftUI
import UIKit

// A public QR always begins with a fresh account read. A card removed on
// another device should also stop displaying while this screen is open.
struct OwnerDeskPublicQR: View {
    let standID: String
    let login: String
    let english: Bool
    let config: Configuration
    let call: ([String: Any]) async throws -> DeskSnapshot
    let update: (DeskSnapshot) -> Void

    @Environment(\.scenePhase) private var phase
    @State private var current: Stand?
    @State private var validUntil = Date.distantPast
    @State private var message: String?
    @State private var attempt = 0

    private var watch: String { phase == .active ? "active-\(attempt)" : "" }
    private var unavailable: String {
        english ? "Your listing must be public and current to share this QR." :
            "La ficha debe estar publicada y vigente para compartir el QR."
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { tick in
            if phase == .active, let current, current.valid(at: tick.date), validUntil > tick.date {
                OwnerDeskShare(stand: current, english: english, config: config)
            } else if let message, phase == .active {
                VStack(alignment: .leading, spacing: 14) {
                    Text(verbatim: message).font(.callout.bold()).foregroundStyle(Color.orangeInk)
                        .accessibilityIdentifier("owner-qr-error")
                    Button { attempt += 1 } label: {
                        Label(english ? "Refresh" : "Actualizar", systemImage: "arrow.clockwise")
                            .font(.headline).frame(minHeight: 44)
                    }.accessibilityIdentifier("owner-qr-refresh")
                }.padding(20).contentColumn()
            } else {
                ProgressView(english ? "Checking listing…" : "Comprobando ficha…")
                    .accessibilityIdentifier("owner-qr-checking")
            }
        }
        .onChange(of: phase) { _, next in if next != .active { current = nil } }
        .task(id: watch) { await verify() }
    }

    @MainActor private func verify() async {
        current = nil
        message = nil
        guard phase == .active else { return }
        while !Task.isCancelled {
            do {
                let fresh = try await call(["action": "me"])
                guard !Task.isCancelled, phase == .active else { return }
                guard fresh.role == "owner", fresh.login == login, !fresh.practice,
                      fresh.profile?.id == standID else {
                    current = nil
                    message = unavailable
                    return
                }
                update(fresh)
                let date = Date()
                guard fresh.state == "active", let stand = fresh.stand, stand.id == standID, stand.valid(at: date),
                      let end = fresh.expiresAt ?? fresh.verifiedAt?.addingTimeInterval(30 * 86400), end > date else {
                    current = nil
                    message = unavailable
                    return
                }
                validUntil = min(end, date.addingTimeInterval(35))
                current = stand
                try await Task.sleep(for: .seconds(20))
            } catch {
                guard !Task.isCancelled else { return }
                current = nil
                message = error.localizedDescription
                return
            }
        }
    }
}

// A read-only test link is a short-lived capability. It never goes into the
// dashboard snapshot, navigation path, shared URL panel, clipboard or storage.
private struct OwnerTrialPass {
    private let token: String
    let ends: Date

    init?(_ result: DeskSnapshot, stand: Stand, deadline: Date) {
        let now = Date()
        guard result.id == stand.id, stand.valid(at: now), deadline > now,
              let token = result.token, token.range(of: #"\A[a-f0-9]{40}\z"#, options: .regularExpression) != nil,
              let end = result.ends, end > now else { return nil }
        self.token = token
        self.ends = min(end, deadline, now.addingTimeInterval(1200))
    }

    func url(english: Bool) -> URL? {
        var link = URLComponents(string: "https://hola-local-playa.vercel.app/manage.html")
        link?.queryItems = [.init(name: "lang", value: english ? "en" : "es")]
        link?.fragment = "view=" + token
        return link?.url
    }
}

struct OwnerDeskTrial: View {
    let stand: Stand
    let version: String
    let deadline: Date
    let english: Bool
    let call: ([String: Any]) async throws -> DeskSnapshot

    @Environment(\.scenePhase) private var phase
    @State private var pass: OwnerTrialPass?
    @State private var previewEnglish = false
    @State private var working = false
    @State private var ended = false
    @State private var expired = false
    @State private var message: String?

    private func t(_ es: String, _ en: String) -> String { english ? en : es }
    private func eligible(_ date: Date) -> Bool {
        !version.isEmpty && deadline > date && stand.valid(at: date)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                Label(t("PRUEBA PRIVADA · SOLO LECTURA", "PRIVATE TEST · READ ONLY"), systemImage: "lock.fill")
                    .font(.caption.bold()).foregroundStyle(Color.orangeInk)
                Text(verbatim: stand.name).font(.display(28)).accessibilityAddTraits(.isHeader)
                Text(t("Escanea con otro teléfono para ver la ficha como cliente. Cualquier persona con el QR podrá verla hasta que venza. No lo publiques.",
                       "Scan with another phone to see the customer view. Anyone with the QR can view it until it expires. Keep it private."))
                    .font(.callout).fixedSize(horizontal: false, vertical: true)
                Label(t("Solo para pruebas. Sin pedidos ni contactos reales.",
                        "Test only. No real orders or contacts."), systemImage: "eye")
                    .font(.subheadline.bold()).padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.sand, in: RoundedRectangle(cornerRadius: 15))
                TimelineView(.periodic(from: .now, by: 1)) { tick in
                    controls(at: tick.date)
                }
            }.padding(18).contentColumn()
        }
        .privacySensitive()
        .navigationBarBackButtonHidden(working)
        .task(id: pass?.ends) {
            guard let end = pass?.ends else { return }
            do { try await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow))) }
            catch { return }
            guard !Task.isCancelled, pass?.ends == end else { return }
            pass = nil
            expired = true
        }
    }

    @ViewBuilder private func controls(at date: Date) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if working {
                ProgressView(t("Un momento…", "One moment…")).frame(maxWidth: .infinity, minHeight: 80)
            } else if phase != .active {
                Label(t("QR oculto", "QR hidden"), systemImage: "lock.fill")
                    .frame(maxWidth: .infinity, minHeight: 200)
            } else {
                if let message {
                    Text(verbatim: message).font(.callout.bold()).foregroundStyle(Color.orangeInk)
                        .accessibilityIdentifier("owner-trial-error")
                }
                if ended {
                    Label(t("Acceso de prueba desactivado.", "Test access disabled."), systemImage: "checkmark.circle")
                        .font(.headline).foregroundStyle(Color.lagoon)
                        .accessibilityIdentifier("owner-trial-ended")
                }
                if !eligible(date) {
                    Text(t("Reactiva la ficha para crear un nuevo QR.", "Restore your listing to create a new QR."))
                        .foregroundStyle(Color.orangeInk)
                } else if let pass, pass.ends > date {
                    OrganizerCountdown(ends: pass.ends, english: english)
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("owner-trial-countdown")
                    Picker(t("Idioma de la prueba", "Test language"), selection: $previewEnglish) {
                        Text("Español").tag(false)
                        Text("English").tag(true)
                    }.pickerStyle(.segmented).accessibilityIdentifier("owner-trial-language")
                    if let url = pass.url(english: previewEnglish) {
                        OwnerDeskTrialImage(url: url, english: english).id(previewEnglish)
                    }
                    Text(t("Cerrar esta pantalla no anula el QR. Para terminar antes, desactívalo aquí.",
                           "Leaving this screen does not cancel the QR. Disable it here to end access early."))
                        .font(.footnote).foregroundStyle(Color.slate)
                } else {
                    if expired || pass != nil {
                        Text(t("El QR venció.", "This QR has expired."))
                            .font(.headline).foregroundStyle(Color.orangeInk)
                            .accessibilityIdentifier("owner-trial-expired")
                    }
                    Text(t("Dura hasta 20 minutos. Crear un QR nuevo desactiva el anterior.",
                           "Lasts up to 20 minutes. A new QR disables the previous one."))
                        .font(.footnote).foregroundStyle(Color.slate)
                    Button { perform(create: true) } label: {
                        LargeAction(label: t("Crear QR privado", "Create private QR"), symbol: "qrcode")
                    }.buttonStyle(.plain).accessibilityIdentifier("owner-trial-create")
                }
                if !ended {
                    Button(role: .destructive) { perform(create: false) } label: {
                        Label(pass == nil ? t("Desactivar QR anterior", "Disable previous QR") :
                                t("Desactivar QR de prueba", "Disable test QR"), systemImage: "lock.slash")
                            .font(.subheadline.bold()).foregroundStyle(Color.orangeInk).frame(minHeight: 44)
                    }.accessibilityIdentifier("owner-trial-end")
                }
            }
        }
    }

    private func perform(create: Bool) {
        guard !working, phase == .active else { return }
        var payload: [String: Any] = ["action": "endTrial", "id": stand.id]
        if create {
            guard eligible(Date()) else { return }
            payload = ["action": "trial", "id": stand.id, "version": version]
        }
        working = true
        pass = nil
        ended = false
        expired = false
        message = nil
        Task { @MainActor in
            defer { working = false }
            do {
                let result = try await call(payload)
                if create {
                    guard let issued = OwnerTrialPass(result, stand: stand, deadline: deadline) else {
                        message = t("No pudimos comprobar el QR. Actualiza tu ficha antes de continuar.",
                                    "Couldn’t verify the QR. Refresh your listing before continuing.")
                        return
                    }
                    pass = issued
                } else {
                    ended = true
                }
            } catch {
                message = error.localizedDescription
            }
        }
    }
}

private struct OwnerDeskTrialImage: View {
    let url: URL
    let english: Bool
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                    .frame(maxWidth: 235).padding(24)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 18))
                    .accessibilityLabel(english ? "Private customer test QR" : "QR privado de prueba para clientes")
                    .accessibilityIdentifier("owner-trial-qr")
            } else if failed {
                Text(english ? "Couldn’t display the QR. Try reopening the test." :
                     "No se pudo mostrar el QR. Vuelve a abrir la prueba.")
                    .foregroundStyle(Color.orangeInk)
            } else {
                ProgressView().frame(height: 230)
            }
        }
        .frame(maxWidth: .infinity)
        .task(id: url) {
            let link = url
            let result = await Task.detached(priority: .userInitiated) { QRPanel.render(link) }.value
            guard !Task.isCancelled else { return }
            image = result
            failed = result == nil
        }
    }
}
