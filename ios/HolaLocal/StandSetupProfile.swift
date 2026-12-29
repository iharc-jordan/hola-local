import Foundation

// A draft has only owner-reviewed public fields. Live status, identity, approval
// dates, and temporary hours belong to separate operations.
struct SetupProfile: Codable, Hashable {
    var id, name, kind, art: String
    var tagline, landmark, hours: LocalCopy
    var payments: [String]
    var mapsUrl, whatsapp: String?
    var items: [Product]

    private enum CodingKeys: String, CodingKey {
        case id, name, kind, art, tagline, landmark, hours, payments, mapsUrl, whatsapp, items
    }

    // The database checks for every key, including absent optional contacts.
    func encode(to encoder: Encoder) throws {
        var box = encoder.container(keyedBy: CodingKeys.self)
        try box.encode(id, forKey: .id)
        try box.encode(name, forKey: .name)
        try box.encode(kind, forKey: .kind)
        try box.encode(art, forKey: .art)
        try box.encode(tagline, forKey: .tagline)
        try box.encode(landmark, forKey: .landmark)
        try box.encode(hours, forKey: .hours)
        try box.encode(payments, forKey: .payments)
        if let mapsUrl { try box.encode(mapsUrl, forKey: .mapsUrl) }
        else { try box.encodeNil(forKey: .mapsUrl) }
        if let whatsapp { try box.encode(whatsapp, forKey: .whatsapp) }
        else { try box.encodeNil(forKey: .whatsapp) }
        try box.encode(items, forKey: .items)
    }

    static let kinds = ["food", "treat", "laundry"]
    static let covers = ["stand", "tacos", "corn", "ice", "wash"]
    static let methods = ["cash", "card", "transfer"]

    private static func key(_ prefix: String) -> String {
        let digits = UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "")
        return prefix + "-" + String(digits.prefix(12))
    }

    static func blankItem() -> Product {
        let empty = LocalCopy(es: "", en: "")
        return Product(id: key("item"), name: empty, detail: empty, price: 0, meal: false)
    }

    static func blank() -> SetupProfile {
        let empty = LocalCopy(es: "", en: "")
        return SetupProfile(id: key("local"), name: "", kind: "food", art: "stand",
                            tagline: empty, landmark: empty, hours: empty, payments: [],
                            mapsUrl: nil, whatsapp: nil, items: [blankItem()])
    }

    static func from(_ stand: Stand) -> SetupProfile {
        SetupProfile(id: stand.id, name: stand.name, kind: stand.kind, art: stand.art,
                     tagline: stand.tagline, landmark: stand.landmark, hours: stand.hours,
                     payments: stand.payments, mapsUrl: stand.mapsUrl, whatsapp: stand.whatsapp,
                     items: stand.items)
    }

    static func category(_ kind: String) -> LocalCopy {
        switch kind {
        case "treat": return LocalCopy(es: "Postres", en: "Treats")
        case "laundry": return LocalCopy(es: "Lavandería", en: "Laundry")
        default: return LocalCopy(es: "Comida", en: "Food")
        }
    }

    static func method(_ key: String) -> LocalCopy {
        switch key {
        case "card": return LocalCopy(es: "Tarjeta", en: "Card")
        case "transfer": return LocalCopy(es: "Transferencia", en: "Bank transfer")
        default: return LocalCopy(es: "Efectivo", en: "Cash")
        }
    }

    var normalized: SetupProfile {
        var p = self
        p.id = id.setupTrimmed
        p.name = name.setupTrimmed
        p.tagline = tagline.setupCopy(defaultingTo: Self.category(kind))
        p.landmark = landmark.setupCopy()
        p.hours = hours.setupCopy()
        p.mapsUrl = mapsUrl?.setupNonempty
        if let raw = whatsapp?.setupNonempty {
            // Ignore common formatting only. Never guess a country calling code.
            let number = raw.hasPrefix("+") ? String(raw.dropFirst()) : raw
            let digits = String(number.filter { !" ()-.\u{00a0}\u{202f}".contains($0) })
            p.whatsapp = digits.isEmpty ? raw : digits
        } else {
            p.whatsapp = nil
        }
        p.items = items.map { item in
            Product(id: item.id.setupTrimmed, name: item.name.setupCopy(), detail: item.detail.setupCopy(),
                    price: item.price, meal: kind == "food" && item.meal)
        }
        return p
    }

    var ready: Bool { problem == nil }
    var problem: SetupProblem? { normalized.validate() }

    private func validate() -> SetupProblem? {
        guard id.setupMatches(#"\A[a-z0-9][a-z0-9-]{0,63}\z"#), !id.hasPrefix("demo-") else {
            return SetupProblem(1, "identity", "Usa una ficha nueva o un negocio real.",
                                "Use a new profile or an existing real business.")
        }
        guard name.setupValid(limit: 120) else {
            return SetupProblem(1, "name", "Escribe el nombre del negocio, hasta 120 caracteres.",
                                "Enter the business name, up to 120 characters.")
        }
        guard Self.kinds.contains(kind), Self.covers.contains(art) else {
            return SetupProblem(1, "category", "Elige un giro y una portada.", "Choose a category and a cover.")
        }
        if let error = tagline.setupProblem(1, "tagline", "descripción", "description") { return error }
        guard (1...60).contains(items.count) else {
            return SetupProblem(2, "products", "Agrega de 1 a 60 artículos.", "Include 1 to 60 items.")
        }
        var ids = Set<String>()
        for (i, item) in items.enumerated() {
            guard item.id.setupMatches(#"\A[a-z0-9][a-z0-9_-]{0,63}\z"#),
                  ids.insert(item.id).inserted else {
                return SetupProblem(2, "products", "Vuelve a agregar el artículo \(i + 1).",
                                    "Remove and add item \(i + 1) again.", item: i)
            }
            if let error = item.name.setupProblem(2, "item-\(i)", "nombre", "name", item: i) { return error }
            guard (1...999_999).contains(item.price) else {
                return SetupProblem(2, "price-\(i)", "Artículo \(i + 1) · Usa pesos enteros de 1 a 999999.",
                                    "Item \(i + 1) · Enter 1 to 999999 whole pesos.", item: i)
            }
            if let error = item.detail.setupProblem(2, "detail-\(i)", "porción o unidad",
                                                    "portion or unit", item: i) { return error }
        }
        if let error = landmark.setupProblem(3, "landmark", "referencia pública", "public landmark") { return error }
        if let error = hours.setupProblem(3, "hours", "horario habitual", "regular hours") { return error }
        guard (1...3).contains(payments.count), Set(payments).count == payments.count,
              payments.allSatisfy({ Self.methods.contains($0) }) else {
            return SetupProblem(3, "payments", "Elige al menos una forma de pago.",
                                "Select at least one payment method.")
        }
        if let phone = whatsapp, !phone.setupMatches(#"\A[1-9][0-9]{7,14}\z"#) {
            return SetupProblem(3, "whatsapp", "Usa de 8 a 15 dígitos con código de país.",
                                "Use 8 to 15 digits including the country code.")
        }
        if let address = mapsUrl, !Self.isMap(address) {
            return SetupProblem(3, "maps", "Pega un enlace https de Apple Maps o Google Maps.",
                                "Paste an https link from Apple Maps or Google Maps.")
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.withoutEscapingSlashes]
        // jsonb::text adds a space after each structural colon and comma.
        let spaces = 28 + payments.count + 16 * items.count
        guard let json = try? encoder.encode(self), json.count + spaces <= 65_536 else {
            return SetupProblem(2, "products", "La ficha es muy larga. Acorta las descripciones.",
                                "This profile is too long. Shorten some descriptions.")
        }
        return nil
    }

    private static func isMap(_ text: String) -> Bool {
        // Use the intersection of the SQL allowlist and the native/web readers.
        let format = #"\Ahttps://(?:maps\.apple\.com/|maps\.google\.com/(?:\?|maps[/?])|(?:www\.)?google\.com/maps[/?]|maps\.app\.goo\.gl/)[^\s\p{Cc}\\]+\z"#
        guard text.setupValid(limit: 1024), text.setupMatches(format),
              let url = URL(string: text), url.scheme == "https", url.user == nil,
              url.password == nil, url.port == nil, let host = url.host else { return false }
        let path = url.path
        guard !path.split(separator: "/").contains("..") else { return false }
        if ["maps.apple.com","maps.google.com","maps.app.goo.gl"].contains(host) { return true }
        return ["google.com","www.google.com"].contains(host) && (path == "/maps" || path.hasPrefix("/maps/"))
    }
}

struct SetupProblem: Equatable {
    let step: Int
    let field: String
    let message: LocalCopy
    let item: Int?

    init(_ step: Int, _ field: String, _ es: String, _ en: String, item: Int? = nil) {
        self.step = step
        self.field = field
        self.message = LocalCopy(es: es, en: en)
        self.item = item
    }
}

private extension String {
    var setupTrimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var setupNonempty: String? { setupTrimmed.isEmpty ? nil : setupTrimmed }

    func setupMatches(_ pattern: String) -> Bool {
        range(of: pattern, options: .regularExpression) != nil
    }

    func setupValid(limit: Int) -> Bool {
        guard !isEmpty, unicodeScalars.count <= limit else { return false }
        return !unicodeScalars.contains { scalar in
            switch scalar.value {
            case 0...8, 11...12, 14...31, 127...159, 0x202A...0x202E, 0x2066...0x2069: return true
            default: return false
            }
        }
    }
}

private extension LocalCopy {
    func setupCopy(defaultingTo fallback: LocalCopy? = nil) -> LocalCopy {
        let original = es.setupNonempty ?? fallback?.es ?? ""
        let translation = en.setupNonempty ?? (es.setupNonempty == nil ? fallback?.en : nil) ?? original
        return LocalCopy(es: original, en: translation)
    }

    func setupProblem(_ step: Int, _ key: String, _ spanish: String, _ english: String,
                      item: Int? = nil) -> SetupProblem? {
        let inSpanish = es.setupValid(limit: 360)
        if inSpanish && en.setupValid(limit: 360) { return nil }
        let prefix = item.map { "Artículo \($0 + 1) · " } ?? ""
        let englishPrefix = item.map { "Item \($0 + 1) · " } ?? ""
        let suffix = inSpanish ? " (EN)" : ""
        return SetupProblem(step, key + (inSpanish ? "-en" : ""),
                            prefix + "Revisa \(spanish)\(suffix). Usa de 1 a 360 caracteres.",
                            englishPrefix + "Check the \(english)\(suffix). Use 1 to 360 characters.", item: item)
    }
}
