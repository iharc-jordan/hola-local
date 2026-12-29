import Foundation

// Value types shared by the app, offline order builder and command-line checks.
struct LocalCopy: Codable, Hashable {
    let es: String
    let en: String
    func text(_ english: Bool) -> String { english ? en : es }
}

struct Product: Codable, Identifiable, Hashable {
    let id: String
    let name: LocalCopy
    let detail: LocalCopy
    var price: Int
    let meal: Bool
}

enum Opening: String, Codable, CaseIterable {
    case open, rain, closed, unknown, scheduledClosed
    case soldOut = "sold_out"

    var paused: Bool { self != .open && self != .unknown }
    func label(_ en: Bool) -> String {
        switch self {
        case .open: return en ? "Open" : "Abierto"
        case .rain: return en ? "Rain break" : "Pausa por lluvia"
        case .closed: return en ? "Closed" : "Cerrado"
        case .scheduledClosed: return en ? "Scheduled closed" : "Hoy no abre"
        case .soldOut: return en ? "Sold out" : "Se acabó"
        case .unknown: return en ? "Check first" : "Por confirmar"
        }
    }
    var symbol: String {
        switch self {
        case .open: return "checkmark.circle.fill"
        case .rain: return "cloud.rain.fill"
        case .closed: return "moon.fill"
        case .scheduledClosed: return "calendar.badge.minus"
        case .soldOut: return "minus.circle.fill"
        case .unknown: return "clock"
        }
    }
}

struct SpecialHours: Codable, Identifiable, Hashable {
    let day: String
    let mode: String
    let opens, closes: String?
    var id: String { day }
    static let zone = TimeZone(identifier: "America/Cancun")!
    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone
        return c
    }

    static func date(_ time: Date, offset: Int = 0) -> String {
        let local = calendar.date(byAdding: .day, value: offset, to: time) ?? time
        let d = calendar.dateComponents([.year,.month,.day], from: local)
        return String(format: "%04d-%02d-%02d", d.year!, d.month!, d.day!)
    }

    static func clock(_ time: Date) -> String {
        let d = calendar.dateComponents([.hour,.minute], from: time)
        return String(format: "%02d:%02d", d.hour!, d.minute!)
    }

    func active(at now: Date) -> Bool {
        let current = Self.date(now)
        let expected = day == current || day == Self.date(now, offset: 1)
        if mode == "closed" { return expected && opens == nil && closes == nil }
        let pattern = #"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$"#
        guard mode == "hours", let a = opens, let b = closes, a != b,
              a.range(of: pattern, options: .regularExpression) != nil,
              b.range(of: pattern, options: .regularExpression) != nil else { return false }
        return expected || (day == Self.date(now, offset: -1) && a > b && Self.clock(now) < b)
    }

    func description(at now: Date, en: Bool) -> String {
        let today = Self.date(now)
        let when = day == today ? (en ? "Today" : "Hoy") :
            (day < today ? (en ? "Since yesterday" : "Desde ayer") : (en ? "Tomorrow" : "Mañana"))
        guard let opens, let closes else { return when + (en ? " · Closed" : " · Cerrado") }
        return when + " · " + opens + " – " + closes + (opens > closes ? (en ? " (+1 day)" : " (+1 día)") : "")
    }
}

// Delivery handoffs are opt-in and always point to the restaurant itself.
// Do not include tracking or address data pasted with a shared link.
struct OrderChannels: Codable, Hashable {
    var uberEats: String?
    var rappi: String?

    static func clean(_ input: String, uber: Bool) -> URL? {
        let raw = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.count <= 8192,
              raw.range(of: #"(?i)^https://[a-z0-9.-]+/"#, options: .regularExpression) != nil,
              !raw.contains("\\"), raw.rangeOfCharacter(from: .controlCharacters) == nil,
              let value = URLComponents(string: raw),
              let host = value.host?.lowercased(), value.user == nil, value.password == nil, value.port == nil
        else { return nil }
        let domain = uber ? "ubereats.com" : "rappi.com.mx"
        guard [domain, "www." + domain].contains(host) else { return nil }
        var path = value.percentEncodedPath
        if path.hasSuffix("/") { path.removeLast() }
        guard path.count <= 400, !path.contains("/."), !path.lowercased().contains("%2e"),
              !path.lowercased().contains("%2f"), let unescaped = path.removingPercentEncoding,
              unescaped.range(of: #"^[\p{L}\p{M}\p{N}./_~-]+$"#, options: .regularExpression) != nil else { return nil }
        let rule = uber
            ? #"^/(?:(?:mx|mx-en)/)?store/(?:[a-zA-Z0-9._~-]|%[A-Fa-f0-9]{2}){1,280}/[a-zA-Z0-9_-]{10,64}$"#
            : #"^/restaurantes/[0-9]{4,15}-(?:[a-zA-Z0-9._~-]|%[A-Fa-f0-9]{2}){1,280}$"#
        guard path.range(of: rule, options: .regularExpression) != nil else { return nil }
        return URL(string: "https://www." + domain + path)
    }

    func destination(uber: Bool) -> URL? {
        Self.clean((uber ? uberEats : rappi) ?? "", uber: uber)
    }
}

struct Stand: Codable, Identifiable, Hashable {
    let id, name, kind, art: String
    let tagline, landmark, hours: LocalCopy
    let payments: [String]
    let mapsUrl: String?
    let whatsapp: String?
    var verifiedAt: Date?
    var updatedAt: Date?
    var until: Date?
    var status: Opening
    var unavailable: [String]
    var items: [Product]
    var specialHours: [SpecialHours]?
    var channels: OrderChannels?

    var isExample: Bool { id.hasPrefix("demo-") }
    var laundry: Bool { kind == "laundry" }

    func valid(at now: Date) -> Bool {
        guard !isExample, let day = verifiedAt else { return false }
        return day > now.addingTimeInterval(-30 * 86400) && day <= now.addingTimeInterval(60)
    }

    func schedule(at now: Date) -> [SpecialHours] {
        (specialHours ?? []).filter { $0.active(at: now) }
    }

    func state(at now: Date, online: Bool) -> Opening {
        let latest = liveStatus(at: now, online: online)
        guard latest == .unknown, isExample || (online && valid(at: now)),
              let plan = schedule(at: now).first, plan.day == SpecialHours.date(now), plan.mode == "closed"
        else { return latest }
        return .scheduledClosed
    }

    func liveStatus(at now: Date, online: Bool) -> Opening {
        guard (isExample || (online && valid(at: now))), let stamp = updatedAt,
              let end = until, stamp <= now.addingTimeInterval(60), stamp < end,
              end > now, end.timeIntervalSince(stamp) <= 14401 else { return .unknown }
        if status == .open && !items.isEmpty && items.allSatisfy({ unavailable.contains($0.id) }) { return .soldOut }
        return status
    }

    func serves(_ item: Product, at now: Date, online: Bool) -> Bool {
        let current = state(at: now, online: online)
        return !current.paused && (current != .open || !unavailable.contains(item.id))
    }

    func meals(at now: Date, online: Bool) -> [Product] {
        if kind != "food" { return [] }
        return items.filter { $0.meal && serves($0, at: now, online: online) }
    }

    func displayItem(search: String = "", at now: Date, online: Bool, forCard: Bool = false) -> Product? {
        let usual = kind == "food" ? items.filter { $0.meal } : items
        let choices = forCard && !search.isEmpty ? items : usual
        // Resolve the dish they asked for first. A sold-out or unaffordable item
        // must not silently turn into a different dish with a similar name.
        let terms = Set(search.terms)
        var strongest = 0
        var matches: [Product] = []
        for item in choices {
            let name = (item.name.es + " " + item.name.en).folded
            let detail = (item.detail.es + " " + item.detail.en).folded
            var score = 0
            for term in terms {
                if name.contains(term) { score += terms.count + 2 }
                else if detail.contains(term) { score += terms.count + 1 }
            }
            if score > strongest { matches.removeAll(); strongest = score }
            if score == strongest { matches.append(item) }
        }
        if strongest == 0 { matches = usual }
        if let item = matches.filter({ serves($0, at: now, online: online) }).min(by: { $0.price < $1.price }) {
            return item
        }
        return forCard && strongest > 0 && state(at:now, online:online) == .open ?
            matches.min(by: { $0.price < $1.price }) : nil
    }

    func matches(_ query: String) -> Bool {
        if query.isEmpty { return true }
        var all = [name, tagline.es, tagline.en, landmark.es, landmark.en]
        for item in items { all += [item.name.es, item.name.en, item.detail.es, item.detail.en] }
        let words = all.joined(separator: " ").folded
        return query.terms.allSatisfy { words.contains($0) }
    }

    func mapURL(at now: Date, online: Bool) -> URL? {
        guard online, valid(at: now), let mapsUrl, let url = URL(string: mapsUrl),
              url.scheme == "https", let host = url.host, url.user == nil,
              url.password == nil, url.port == nil else { return nil }
        if ["maps.apple.com", "maps.google.com", "maps.app.goo.gl"].contains(host) { return url }
        if ["www.google.com", "google.com", "www.google.com.mx"].contains(host),
           url.path == "/maps" || url.path.hasPrefix("/maps/") { return url }
        return nil
    }

    func messageURL(_ text: String, at now: Date, online: Bool) -> URL? {
        guard online, valid(at: now), !state(at: now, online: online).paused,
              !text.isEmpty, let phone = whatsapp,
              phone.range(of: "^[1-9][0-9]{7,14}$", options: .regularExpression) != nil,
              var parts = URLComponents(string: "https://wa.me/" + phone) else { return nil }
        parts.queryItems = [URLQueryItem(name: "text", value: text)]
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return parts.url
    }

    static func examples(_ data: Data, reference: Date) throws -> [Stand] {
        let examples = try JSONDecoder().decode([Stand].self, from: data)
        return examples.enumerated().compactMap { index, original -> Stand? in
            guard original.isExample, original.whatsapp == nil, original.mapsUrl == nil else { return nil }
            var stand = original
            stand.verifiedAt = reference.addingTimeInterval(-86400 * Double(index + 1))
            if stand.status != .unknown {
                let minutes = [8.0,21,45,0][min(index,3)]
                stand.updatedAt = reference.addingTimeInterval(-minutes * 60)
                stand.until = stand.updatedAt?.addingTimeInterval(7200)
            }
            return stand
        }
    }

    static func released(_ data: Data, at now: Date) throws -> [Stand] {
        let json = JSONDecoder()
        let whole = ISO8601DateFormatter()
        let millis = ISO8601DateFormatter()
        millis.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        json.dateDecodingStrategy = .custom { decoder in
            let box = try decoder.singleValueContainer()
            let value = try box.decode(String.self)
            guard let date = millis.date(from: value) ?? whole.date(from: value) else {
                throw DecodingError.dataCorruptedError(in: box, debugDescription: "Invalid confirmation time")
            }
            return date
        }
        let rows = try json.decode([Stand].self, from: data)
        return rows.filter {
            $0.valid(at: now) && !$0.items.isEmpty && $0.items.count <= 60 &&
            $0.items.allSatisfy { (1...999999).contains($0.price) } &&
            Set($0.items.map(\.id)).count == $0.items.count
        }
    }
}

// A pasted negative sign or decimal must never quietly change a peso amount.
enum WholePesos {
    static func parse(_ input: String, upTo limit: Int = 99_999) -> Int? {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text.count <= String(limit).count, text.allSatisfy({ $0.isASCII && $0.isNumber }),
              let result = Int(text), (1...limit).contains(result) else { return nil }
        return result
    }
}

struct Budget: Equatable {
    var people = 2
    var pesos = 200

    func option(at stand: Stand, query: String = "", now: Date, online: Bool) -> Product? {
        guard stand.kind == "food", (1...12).contains(people), pesos > 0,
              let choice = stand.displayItem(search: query, at: now, online: online),
              choice.price * people <= pesos else { return nil }
        return choice
    }
}

struct Picks: Equatable {
    var kind = ""
    var query = ""
    var openOnly = false
    var cash = false
    var budget: Budget?

    var filtering: Bool { self != Picks() }

    func results(in stands: [Stand], at now: Date, online: Bool) -> [Stand] {
        let order: (Stand) -> Int = { stand in
            switch stand.state(at: now, online: online) {
            case .open: return 0
            case .unknown: return 1
            default: return 2
            }
        }
        let matches = stands.filter { s in
            guard (s.isExample || s.valid(at: now)), s.matches(query),
                  (kind.isEmpty || kind == s.kind), (!cash || s.payments.contains("cash")),
                  (!openOnly || s.state(at: now, online: online) == .open) else { return false }
            if let budget { return budget.option(at: s, query: query, now: now, online: online) != nil }
            return true
        }.sorted { order($0) < order($1) }
        guard matches.count > 1, !matches.contains(where: \.isExample) else { return matches }
        // Rotate real listings once per Playa day within each availability tier.
        let days = Int(floor((now.timeIntervalSince1970 + Double(SpecialHours.zone.secondsFromGMT(for: now))) / 86400))
        var rotated = [Stand]()
        for rank in 0...2 {
            let group = matches.filter { order($0) == rank }
            if group.isEmpty { continue }
            let start = (days % group.count + group.count) % group.count
            rotated += group.dropFirst(start)
            rotated += group.prefix(start)
        }
        return rotated
    }

    func next(to stand: Stand, in stands: [Stand], at now: Date, online: Bool) -> Stand? {
        var other = self
        other.query = ""
        other.kind = stand.kind
        if stand.kind != "food" { other.budget = nil }
        return other.results(in: stands, at: now, online: online).first { candidate in
            candidate.id != stand.id && candidate.isExample == stand.isExample &&
                candidate.items.contains { candidate.serves($0, at: now, online: online) }
        }
    }
}

struct OrderLine: Identifiable, Hashable, Codable {
    let id: String
    let spanish: String
    let quantity: Int
    let price: Int
    var subtotal: Int { price * quantity }
}

struct Ticket: Equatable {
    var lines: [OrderLine]
    var unavailable: Bool = false
    var total: Int { lines.reduce(0) { $0 + $1.subtotal } }
    var count: Int { lines.reduce(0) { $0 + $1.quantity } }
    var ready: Bool { !lines.isEmpty && !unavailable }

    init(lines: [OrderLine]) { self.lines = lines }

    init(_ stand: Stand, amounts: [String: Int], now: Date, online: Bool) {
        lines = stand.items.compactMap { product in
            guard let qty = amounts[product.id], (1...24).contains(qty),
                  stand.serves(product, at: now, online: online) else { return nil }
            return OrderLine(id: product.id, spanish: product.name.es, quantity: qty, price: product.price)
        }
        unavailable = lines.count != amounts.values.filter { $0 != 0 }.count
    }

    func text(name: String?, example: Bool, service: Bool, takeaway: Bool, notes: [String]) -> String {
        guard ready else { return "" }
        var parts = [String]()
        if example { parts.append("EJEMPLO · Sin pedidos reales") }
        if let name { parts.append(name) }
        parts.append(service ? "Hola, ¿me podría confirmar estos servicios?" :
            (takeaway ? "Hola, ¿me prepara esto para llevar, por favor?" : "Hola, ¿me prepara esto para comer aquí, por favor?"))
        for line in lines { parts.append("\(line.quantity) × \(line.spanish) · $\(line.subtotal)") }
        parts.append(contentsOf: notes)
        parts.append("Total estimado $\(total) MXN. ¿Me confirma el precio y la disponibilidad? ¡Gracias!")
        return parts.joined(separator: "\n")
    }
}

// A private repeat order is a saved note, never a business listing. Deliberately
// keep the cash amount, split, unsubmitted fields and any stand identifiers out.
struct CounterOrder: Identifiable, Codable, Equatable {
    static let limit = 8
    let id: UUID
    let name: String
    let date: Date
    let lines: [OrderLine]
    let requests: [String]

    var valid: Bool {
        guard Self.validName(name, limit: 52), (1...30).contains(lines.count),
              Set(lines.map(\.id)).count == lines.count, requests.count <= 4,
              requests.allSatisfy({ Self.validName($0, limit: 75) }) else { return false }
        return lines.allSatisfy { line in
            UUID(uuidString: line.id) != nil && Self.validName(line.spanish, limit: 90) &&
            (1...99_999).contains(line.price) && (1...24).contains(line.quantity)
        }
    }

    static func validName(_ s: String, limit: Int) -> Bool {
        s.count <= limit && s.utf8.count <= limit * 8 &&
        s.rangeOfCharacter(from: .controlCharacters) == nil &&
        s.rangeOfCharacter(from: .alphanumerics) != nil
    }

    static func stored(_ data: Data?) -> [CounterOrder] {
        guard let data, data.count < 512_000,
              let entries = try? JSONDecoder().decode([CounterOrder].self, from: data) else { return [] }
        var seen: Set<UUID> = []
        return Array(entries.filter { $0.valid && seen.insert($0.id).inserted }.prefix(limit))
    }

    func reviewed(_ prices: [String]) -> Ticket? {
        guard valid, prices.count == lines.count else { return nil }
        var result = [OrderLine]()
        for (line, raw) in zip(lines, prices) {
            guard let price = WholePesos.parse(raw) else { return nil }
            result.append(OrderLine(id: line.id, spanish: line.spanish, quantity: line.quantity, price: price))
        }
        return Ticket(lines: result)
    }
}

struct Configuration: Decodable {
    let site: URL
    let endpoint: URL
    let publishableKey: String

    func manage(english: Bool) -> URL {
        site.appendingPathComponent("manage.html").appending(queryItems: [
            URLQueryItem(name: "lang", value: english ? "en" : "es")
        ])
    }

    func menuTool(english: Bool) -> URL {
        site.appendingPathComponent("menu.html").appending(queryItems: [
            URLQueryItem(name: "lang", value: english ? "en" : "es")
        ])
    }

    func link(english: Bool, stand: Stand? = nil, welcome: Bool = false, owner: Bool = false, counter: Bool = false, demo: Bool = false) -> URL {
        var parts = URLComponents(url: site, resolvingAgainstBaseURL: false)!
        var items = [URLQueryItem(name: "lang", value: english ? "en" : "es")]
        if let stand { items.append(.init(name: "stand", value: stand.id)) }
        if demo || stand?.isExample == true { items.append(.init(name: "demo", value: "1")) }
        if welcome { items.append(.init(name: "welcome", value: "1")) }
        if counter { items.append(.init(name: "counter", value: "1")) }
        if owner { items.append(.init(name: "owner", value: "1")) }
        parts.path = "/"
        parts.queryItems = items
        return parts.url ?? site
    }
}

extension String {
    var folded: String { folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX")) }
    var terms: [String] { folded.split(whereSeparator: { $0.isWhitespace }).map(String.init) }
}
