import Foundation

// Only the private owner screen decodes this branch of a desk response.
// Amounts, including item prices here, are integer MXN centavos.
struct SalesBook: Codable {
    let active: SalesShift?
    let recent: [SalesShift]
    let detail: SalesShift?
    let today: SalesDay?
}

// The server calculates the calendar day independently of shift boundaries.
struct SalesDay: Codable {
    let day: String
    let sales, expenses: Int
    let saleCount, expenseCount: Int
    let byMethod: [String: SalesTotals]
}

// A history summary has no version or entries. Full shifts have both.
struct SalesShift: Codable, Identifiable {
    let id: String
    let openedAt: Date
    let closedAt: Date?
    let opening: Int
    let counted: Int?
    let sales, expenses, expected: Int
    let difference: Int?
    let saleCount, expenseCount: Int
    let byMethod: [String: SalesTotals]
    let version: String?
    let entries: [SalesEntry]?
}

struct SalesTotals: Codable {
    let sales, expenses: Int
}

struct SalesEntry: Codable, Identifiable {
    let id: String
    let createdAt: Date
    let kind: String
    let amount: Int
    let method: String
    let category: String?
    let voidedAt: Date?
    let lines: [SalesLine]?
}

struct SalesLine: Codable {
    let item, name: String
    let price, quantity: Int
}

enum SalesMoney {
    static let maximum = 9_999_999_999

    // Round to the nearest centavo, with exact halves rounded up. Avoid
    // floating-point conversion and adding half a count to a large sum.
    static func average(_ sales: Int, count: Int) -> Int? {
        guard count > 0, sales >= 0 else { return nil }
        let remainder = sales % count
        return sales / count + (remainder >= count - remainder ? 1 : 0)
    }

    // Parse manually. A partial decimal, exponent or thousands separator
    // must never change the amount that's written to the owner's record.
    static func parse(_ raw: String) -> Int? {
        let value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let fields = value.replacingOccurrences(of: ",", with: ".")
            .split(separator: ".", omittingEmptySubsequences: false)
        guard fields.count == 1 || fields.count == 2,
              (1...8).contains(fields[0].count),
              fields.allSatisfy({ $0.allSatisfy { $0.isASCII && $0.isNumber } }),
              let whole = Int(fields[0]) else { return nil }
        if fields.count == 1 { return whole * 100 }
        guard (1...2).contains(fields[1].count), let cents = Int(fields[1]) else { return nil }
        return whole * 100 + (fields[1].count == 1 ? cents * 10 : cents)
    }

    static func decimal(_ cents: Int) -> String {
        let tail = cents.magnitude % 100
        return (cents < 0 ? "-" : "") + String(cents.magnitude / 100) + "." +
            (tail < 10 ? "0" : "") + String(tail)
    }

    static func show(_ cents: Int) -> String {
        let amount = (cents.magnitude / 100).formatted(.number.locale(Locale(identifier: "es_MX")))
        let tail = cents.magnitude % 100
        let fraction = tail == 0 ? "" : (tail < 10 ? ".0" : ".") + String(tail)
        return (cents < 0 ? "−$" : "$") + amount + fraction
    }
}

struct SalesCopy {
    let english: Bool

    func callAsFunction(_ es: String, _ en: String) -> String { english ? en : es }

    static let methods = ["cash", "card", "transfer"]
    static let categories = ["supplies", "transport", "rent", "utilities", "labor", "other"]

    func method(_ key: String) -> String {
        switch key {
        case "cash": return callAsFunction("Efectivo", "Cash")
        case "card": return callAsFunction("Tarjeta", "Card")
        case "transfer": return callAsFunction("Transferencia", "Bank transfer")
        default: return "—"
        }
    }

    func category(_ key: String?) -> String {
        switch key ?? "" {
        case "supplies": return callAsFunction("Insumos", "Supplies")
        case "transport": return callAsFunction("Transporte", "Transport")
        case "rent": return callAsFunction("Renta", "Rent")
        case "utilities": return callAsFunction("Servicios básicos", "Utilities")
        case "labor": return callAsFunction("Mano de obra", "Labor")
        default: return callAsFunction("Otros", "Other")
        }
    }

    func formatter(full: Bool = false) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: english ? "en_US" : "es_MX")
        f.timeZone = TimeZone(identifier: "America/Cancun")
        if full { f.dateFormat = "yyyy-MM-dd HH:mm:ss" }
        else { f.dateFormat = english ? "MMM d, yyyy · h:mm a" : "d MMM yyyy · HH:mm" }
        return f
    }

    func date(_ date: Date) -> String {
        formatter().string(from: date)
    }
}

struct SalesCart {
    let items: [Product]
    let quantities: [String: Int]

    var lines: [SalesLine] {
        items.compactMap { item in
            guard let count = quantities[item.id], (1...99).contains(count),
                  (1...999_999).contains(item.price) else { return nil }
            return SalesLine(item: item.id, name: item.name.es, price: item.price * 100, quantity: count)
        }
    }

    var total: Int { lines.reduce(0) { $0 + $1.price * $1.quantity } }

    func sale(method: String) -> [String: Any]? {
        let selected = lines
        guard SalesCopy.methods.contains(method), (1...60).contains(selected.count),
              selected.count == quantities.count, Set(selected.map(\.item)).count == selected.count,
              (1...SalesMoney.maximum).contains(total) else { return nil }
        let rows: [[String: Any]] = selected.map {
            ["item": $0.item, "price": $0.price, "quantity": $0.quantity]
        }
        return ["op": "sale", "method": method, "lines": rows]
    }
}
