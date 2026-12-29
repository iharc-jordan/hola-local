import SwiftUI

// These are calendar days in Playa, independently of when a shift was opened.
// Money is in MXN centavos, including sales on historical item snapshots.
struct SalesWeek: Codable {
    struct Day: Codable {
        let day: String
        let sales, expenses, saleCount, expenseCount: Int
    }

    struct Item: Codable {
        let item, name: String
        let quantity, sales: Int
    }

    let from, through: String
    let sales, expenses, saleCount, expenseCount: Int
    let byMethod: [String: SalesTotals]
    let days: [Day]
    let items: [Item]

    var average: Int? { SalesMoney.average(sales, count: saleCount) }
    var peak: Int { days.reduce(0) { max($0, $1.sales, $1.expenses) } }

    static func date(_ key: String) -> Date? {
        let parts = key.split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 3, let year = Int(parts[0]), let month = Int(parts[1]),
              let day = Int(parts[2]), (1...9999).contains(year), (1...12).contains(month),
              (1...31).contains(day) else { return nil }
        let values = DateComponents(year: year, month: month, day: day, hour: 12)
        guard let result = SpecialHours.calendar.date(from: values), SpecialHours.date(result) == key
        else { return nil }
        return result
    }

    // Compare totals without summing unchecked amounts or imposing the
    // per-entry limit on the whole week's sales.
    private func reconciles(_ amounts: [Int], with total: Int, partial: Bool = false) -> Bool {
        var remaining = total
        for amount in amounts {
            guard amount >= 0, amount <= remaining else { return false }
            remaining -= amount
        }
        return partial || remaining == 0
    }

    // Never fill gaps in a partial report with invented zeroes.
    var complete: Bool {
        let methods = SalesCopy.methods.compactMap { byMethod[$0] }
        guard let first = Self.date(from), days.count == 7, days.last?.day == through,
              methods.count == SalesCopy.methods.count, items.count <= 5,
              reconciles(days.map(\.sales), with: sales),
              reconciles(days.map(\.expenses), with: expenses),
              reconciles(days.map(\.saleCount), with: saleCount),
              reconciles(days.map(\.expenseCount), with: expenseCount),
              reconciles(methods.map(\.sales), with: sales),
              reconciles(methods.map(\.expenses), with: expenses),
              reconciles(items.map(\.sales), with: sales, partial: true) else { return false }
        for item in items {
            guard !item.item.isEmpty, !item.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  item.quantity > 0, item.sales > 0 else { return false }
        }
        return days.enumerated().allSatisfy { index, row in
            SpecialHours.date(first, offset: index) == row.day &&
                (row.sales == 0) == (row.saleCount == 0) &&
                (row.expenses == 0) == (row.expenseCount == 0)
        }
    }
}

// Each visit reads the report independently. There is no copy in the ledger,
// account or navigation path to become stale after a new sale or correction.
struct SalesWeekReport: View {
    let english: Bool
    let practice: Bool
    let call: ([String: Any]) async throws -> DeskSnapshot
    @Environment(\.scenePhase) private var phase
    @State private var week: SalesWeek?
    @State private var loadedAt = Date()
    @State private var failure: String?
    @State private var attempt = 0
    private var t: SalesCopy { SalesCopy(english: english) }
    private var watch: String { phase == .active ? "week-\(attempt)" : "" }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                if let week, phase == .active {
                    HStack {
                        Text(t("Últimos 7 días", "Last 7 days")).font(.display(29))
                            .accessibilityAddTraits(.isHeader).accessibilityIdentifier("sales-week-report")
                        Spacer(minLength: 4)
                        Button { attempt += 1 } label: { Pebble(symbol: "arrow.clockwise") }
                            .accessibilityLabel(t("Actualizar informe", "Refresh report"))
                            .accessibilityIdentifier("sales-week-refresh")
                    }
                    Label(practice ? t("Prueba privada · MXN", "Private practice · MXN") :
                              t("Registro privado · MXN", "Private record · MXN"), systemImage: "lock.fill")
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                    SalesWeekContent(week: week, loadedAt: loadedAt, t: t)
                } else if let failure, phase == .active {
                    Text(t("Últimos 7 días", "Last 7 days")).font(.display(29))
                    Text(verbatim: failure).font(.callout.bold()).foregroundStyle(Color.orangeInk)
                        .accessibilityIdentifier("sales-week-error")
                    Button { attempt += 1 } label: {
                        LargeAction(label: t("Reintentar", "Try again"), symbol: "arrow.clockwise")
                    }.buttonStyle(.plain).accessibilityIdentifier("sales-week-retry")
                } else {
                    ProgressView(t("Cargando informe…", "Loading report…"))
                        .frame(maxWidth: .infinity, minHeight: 130)
                }
            }.padding(18).contentColumn()
        }
        .privacySensitive()
        .onChange(of: phase) { _, next in if next != .active { week = nil } }
        .task(id: watch) { await load() }
    }

    @MainActor private func load() async {
        week = nil
        failure = nil
        guard phase == .active else { return }
        while !Task.isCancelled {
            let day = SpecialHours.calendar.dateInterval(of: .day, for: Date())
            do {
                let response = try await call(["action": "book", "op": "week"])
                guard !Task.isCancelled, phase == .active else { return }
                guard let report = response.week, report.complete else {
                    failure = t("No se pudieron confirmar los siete días. Vuelve a intentarlo.",
                                "We couldn’t verify all seven days. Please try again.")
                    return
                }
                loadedAt = Date()
                week = report
                // A report kept on screen over Playa midnight rolls to a fresh day.
                guard let end = day?.end else { return }
                try await Task.sleep(for: .seconds(max(0.1, end.timeIntervalSinceNow)))
                guard !Task.isCancelled else { return }
                week = nil
            } catch {
                guard !Task.isCancelled else { return }
                failure = error.localizedDescription
                return
            }
        }
    }
}

private struct SalesWeekContent: View {
    let week: SalesWeek
    let loadedAt: Date
    let t: SalesCopy
    @Environment(\.dynamicTypeSize) private var typeSize

    private func date(_ key: String, short: Bool = false) -> String {
        guard let parsed = SalesWeek.date(key) else { return key }
        let format = t.formatter()
        format.dateFormat = short ? t("EEE d MMM", "EEE, MMM d") : t("d MMM yyyy", "MMM d, yyyy")
        return format.string(from: parsed)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            summary
            daily
            bestSellers
            methods
        }
    }

    private var summary: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(verbatim: date(week.from) + " – " + date(week.through))
                .font(.subheadline.bold()).foregroundStyle(Color.mango)
            moneyLine(t("Ventas", "Sales") + " · \(week.saleCount)", amount: week.sales)
                .accessibilityIdentifier("sales-week-sales")
            moneyLine(t("Gastos", "Expenses") + " · \(week.expenseCount)", amount: week.expenses)
                .accessibilityIdentifier("sales-week-expenses")
            Divider().overlay(Color.cream.opacity(0.35))
            moneyLine(t("Promedio por venta", "Average sale"), amount: week.average)
                .accessibilityIdentifier("sales-week-average")
            if week.saleCount == 0 && week.expenseCount == 0 {
                Text(t("Sin movimientos registrados en estos siete días.", "No entries recorded in these seven days."))
                    .font(.callout).accessibilityIdentifier("sales-week-empty")
            } else if week.saleCount == 0 {
                Text(t("Sin ventas registradas para calcular el promedio.",
                       "No sales recorded to calculate an average.")).font(.footnote)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Color.cream).background(Color.ink, in: RoundedRectangle(cornerRadius: 20))
    }

    private func moneyLine(_ title: String, amount: Int?) -> some View {
        let value = amount.map { SalesMoney.show($0) } ?? "—"
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                Text(title).fixedSize()
                Spacer(minLength: 4)
                Text(verbatim: value).bold().fixedSize()
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                Text(verbatim: value).bold()
            }
        }.font(.body.monospacedDigit()).accessibilityElement(children: .combine)
    }

    private var daily: some View {
        let peak = week.peak
        let clock = Regional.string(loadedAt, en: t.english, clock: true)
        return VStack(alignment: .leading, spacing: 12) {
            Text(t("Por día", "By day")).font(.display(23)).accessibilityAddTraits(.isHeader)
            Text(t("Hora de Playa · Actualizado a las ", "Playa time · Updated at ") + clock)
                .font(.footnote).foregroundStyle(Color.slate)
            ForEach(week.days, id: \.day) { day in
                let today = day.day == week.through
                let title = today ? t("Hoy · En curso", "Today · In progress") : date(day.day, short: true)
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: title).font(.subheadline.bold())
                    comparison(sales: day.sales, expenses: day.expenses, peak: peak)
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("sales-week-day-" + day.day)
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    private func comparison(sales: Int, expenses: Int, peak: Int) -> some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) :
            AnyLayout(HStackLayout(alignment: .top, spacing: 14))
        return layout {
            bar(t("Ventas", "Sales"), amount: sales, peak: peak, color: .lagoon)
            bar(t("Gastos", "Expenses"), amount: expenses, peak: peak, color: .orangeInk)
        }
    }

    private func bar(_ label: String, amount: Int, peak: Int, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(verbatim: label + " " + SalesMoney.show(amount)).font(.footnote.monospacedDigit())
                .foregroundStyle(color).fixedSize(horizontal: false, vertical: true)
            if peak > 0 {
                GeometryReader { area in
                    let share = CGFloat(amount) / CGFloat(peak)
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.edge)
                        Capsule().fill(color).frame(width: area.size.width * share)
                    }
                }.frame(height: 5).accessibilityHidden(true)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private var bestSellers: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(t("Más vendidos", "Best sellers")).font(.display(23)).accessibilityAddTraits(.isHeader)
            if week.items.isEmpty {
                Text(t("Sin detalle de artículos vendidos en este periodo.",
                       "No item sales details for this period.")).font(.callout).foregroundStyle(Color.slate)
            } else {
                Text(t("Hasta cinco, por cantidad vendida.", "Up to five, by quantity sold."))
                    .font(.footnote).foregroundStyle(Color.slate)
                ForEach(week.items.indices, id: \.self) { index in
                    let entry = week.items[index]
                    HStack(alignment: .top, spacing: 12) {
                        Text(verbatim: String(index + 1)).font(.subheadline.bold())
                            .frame(minWidth: 30, minHeight: 30).background(Color.mango, in: Circle())
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: entry.name).font(.headline).fixedSize(horizontal: false, vertical: true)
                            Text(verbatim: t("Cantidad ", "Quantity ") + String(entry.quantity) +
                                 t(" · Ventas ", " · Sales ") + SalesMoney.show(entry.sales))
                                .font(.subheadline.monospacedDigit()).foregroundStyle(Color.slate)
                        }
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("sales-week-item-" + entry.item)
                }
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    private var methods: some View {
        DisclosureGroup(t("Por forma de pago", "By payment method")) {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(SalesCopy.methods, id: \.self) { method in
                    if let totals = week.byMethod[method] {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(t.method(method)).font(.subheadline.bold())
                            comparison(sales: totals.sales, expenses: totals.expenses, peak: 0)
                        }.accessibilityElement(children: .combine)
                    }
                }
            }.padding(.top, 12)
        }.font(.headline).padding(16).borderPaper()
    }
}
