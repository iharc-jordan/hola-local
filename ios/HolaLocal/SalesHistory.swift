import SwiftUI
import CoreTransferable
import UniformTypeIdentifiers

struct SalesSummary: View {
    let shift: SalesShift
    let english: Bool
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(t("Desde ", "From ") + t.date(shift.openedAt)).font(.footnote.weight(.medium))
            if let closed = shift.closedAt {
                Text(t("Hasta ", "To ") + t.date(closed)).font(.footnote.weight(.medium))
            }
            Text(t("Efectivo esperado", "Expected cash"))
                .font(.subheadline.bold()).foregroundStyle(Color.mango)
            Text(verbatim: SalesMoney.show(shift.expected) + " MXN")
                .font(.display(32)).minimumScaleFactor(0.65).lineLimit(2)
                .accessibilityIdentifier("sales-expected")
            Divider().overlay(Color.cream.opacity(0.35))
            line(t("Fondo inicial", "Opening cash"), shift.opening)
            line(t("Ventas", "Sales") + " · \(shift.saleCount)", shift.sales)
            line(t("Gastos", "Expenses") + " · \(shift.expenseCount)", shift.expenses)
            if let counted = shift.counted {
                line(t("Efectivo contado", "Counted cash"), counted)
            } else if shift.closedAt != nil {
                Text(t("Sin conteo de efectivo.", "Cash was not counted.")).font(.footnote)
            }
            if let difference = shift.difference {
                line(t("Diferencia", "Difference"), difference)
            }
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Color.cream)
        .background(Color.ink, in: RoundedRectangle(cornerRadius: 20))
    }

    private func line(_ title: String, _ amount: Int) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack {
                Text(title).fixedSize()
                Spacer(minLength: 8)
                Text(verbatim: SalesMoney.show(amount)).bold().fixedSize()
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                Text(verbatim: SalesMoney.show(amount)).bold()
            }
        }.font(.subheadline.monospacedDigit())
    }
}

struct SalesBreakdown: View {
    let shift: SalesShift
    let english: Bool
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(SalesCopy.methods, id: \.self) { method in
                if let totals = shift.byMethod[method] {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(t.method(method)).font(.subheadline.bold())
                        Text(verbatim: t("Ventas ", "Sales ") + SalesMoney.show(totals.sales) +
                             t(" · Gastos ", " · Expenses ") + SalesMoney.show(totals.expenses))
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Color.slate)
                    }
                }
            }
            Text(t("Efectivo esperado = fondo inicial + ventas en efectivo − gastos en efectivo.",
                   "Expected cash = opening cash + cash sales − cash expenses."))
                .font(.footnote).foregroundStyle(Color.slate)
                .fixedSize(horizontal: false, vertical: true)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct SalesEntries: View {
    let entries: [SalesEntry]
    let english: Bool
    let void: ((SalesEntry) -> Void)?
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        LazyVStack(alignment: .leading, spacing: 10) {
            Text(t("Movimientos", "Entries")).font(.display(23)).accessibilityAddTraits(.isHeader)
            ForEach(entries) { entry in
                VStack(alignment: .leading, spacing: 8) {
                    SalesEntryDetail(entry: entry, english: english)
                    if let void, entry.voidedAt == nil {
                        Button { void(entry) } label: {
                            Label(t("Anular", "Void entry"), systemImage: "arrow.uturn.backward")
                                .font(.subheadline.bold()).foregroundStyle(Color.orangeInk)
                                .frame(minHeight: 44)
                        }.accessibilityIdentifier("sales-void-" + entry.id)
                    }
                }.padding(14).frame(maxWidth: .infinity, alignment: .leading).borderPaper(16)
            }
        }
    }
}

struct SalesEntryDetail: View {
    let entry: SalesEntry
    let english: Bool
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        let expense = entry.kind == "expense"
        let name = expense ? t("Gasto", "Expense") + " · " + t.category(entry.category) : t("Venta", "Sale")
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(name).font(.headline).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 6)
                Text(verbatim: SalesMoney.show(entry.amount))
                    .font(.headline.monospacedDigit()).strikethrough(entry.voidedAt != nil)
                    .foregroundStyle(expense ? Color.orangeInk : Color.lagoon)
                    .layoutPriority(1)
            }
            Text(t.method(entry.method) + " · " + t.date(entry.createdAt))
                .font(.footnote).foregroundStyle(Color.slate)
            if let lines = entry.lines {
                ForEach(lines.indices, id: \.self) { i in
                    let item = lines[i]
                    Text(verbatim: "\(item.quantity) × " + item.name + " · " + SalesMoney.show(item.price * item.quantity))
                        .font(.subheadline).fixedSize(horizontal: false, vertical: true)
                }
            }
            if let date = entry.voidedAt {
                Label(t("Anulado", "Voided") + " · " + t.date(date), systemImage: "minus.circle")
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                    .accessibilityIdentifier("sales-voided-" + entry.id)
            }
        }
    }
}

struct SalesHistory: View {
    let shift: SalesShift
    let english: Bool
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(t("Turno cerrado", "Closed shift")).font(.display(29))
                SalesSummary(shift: shift, english: english)
                SalesBreakdown(shift: shift, english: english).padding(16).borderPaper(16)
                SalesExportButton(shift: shift, english: english)
                SalesEntries(entries: shift.entries ?? [], english: english, void: nil)
            }.padding(18).contentColumn()
        }
    }
}

struct SalesExportButton: View {
    let shift: SalesShift
    let english: Bool
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        if shift.entries != nil {
            VStack(alignment: .leading, spacing: 5) {
                ShareLink(item: SalesCSV(shift: shift, english: english),
                          preview: SharePreview(t("Registro de turno · MXN", "Shift record · MXN"),
                                                image: Image(systemName: "tablecells"))) {
                    Label(t("Exportar turno en CSV", "Export shift as CSV"), systemImage: "square.and.arrow.up")
                        .font(.headline).frame(minHeight: 44)
                }.accessibilityIdentifier("sales-export")
                Text(t("El archivo contiene movimientos privados de este turno, incluidos los anulados.",
                       "This file contains private entries for this shift, including voids."))
                    .font(.footnote).foregroundStyle(Color.slate)
            }
        }
    }
}

// In-memory export for the system share sheet. No account, customer or
// transaction identifiers, tendered cash, or credentials are included.
private struct SalesCSV: Transferable {
    let shift: SalesShift
    let english: Bool

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .commaSeparatedText) { (file: SalesCSV) in
            file.contents()
        }
        .suggestedFileName("hola-local-mxn.csv")
    }

    private func quoted(_ raw: String) -> String {
        var field = raw.components(separatedBy: .controlCharacters).joined(separator: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if let first = field.first, "=+-@＝＋－＠".contains(first) { field = "'" + field }
        return "\"" + field.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }

    private func contents() -> Data {
        let t = SalesCopy(english: english)
        let columns = [
            t("Tipo", "Type"), t("Fecha en Playa", "Playa date"), t("Forma de pago", "Method"),
            t("Detalle", "Details"), t("Importe MXN", "Amount MXN"), t("Anulado en Playa", "Voided in Playa")
        ]
        var output = "\u{feff}" + columns.map(quoted).joined(separator: ",") + "\r\n"
        let end = shift.closedAt
        let formatter = t.formatter(full: true)
        func row(_ kind: String, _ at: Date?, _ method: String, _ description: String,
                 _ amount: Int, voided: Date? = nil) -> String {
            let date = at.map { formatter.string(from: $0) } ?? ""
            let cancelled = voided.map { formatter.string(from: $0) } ?? ""
            let values = [quoted(kind), quoted(date), quoted(method), quoted(description),
                          SalesMoney.decimal(amount), quoted(cancelled)]
            return values.joined(separator: ",") + "\r\n"
        }
        let summary = t("Resumen", "Summary")
        output += row(summary, shift.openedAt, "", t("Fondo inicial", "Opening cash"), shift.opening)
        output += row(summary, end, "", t("Ventas", "Sales"), shift.sales)
        output += row(summary, end, "", t("Gastos", "Expenses"), shift.expenses)
        output += row(summary, end, "", t("Efectivo esperado", "Expected cash"), shift.expected)
        if let n = shift.counted { output += row(summary, end, "", t("Efectivo contado", "Counted cash"), n) }
        if let n = shift.difference { output += row(summary, end, "", t("Diferencia", "Difference"), n) }
        for entry in shift.entries ?? [] {
            let expense = entry.kind == "expense"
            let detail = expense ? t.category(entry.category) : (entry.lines ?? []).map {
                "\($0.quantity) × " + $0.name + " · " + SalesMoney.decimal($0.price) + " MXN"
            }.joined(separator: " / ")
            output += row(expense ? t("Gasto", "Expense") : t("Venta", "Sale"), entry.createdAt,
                          t.method(entry.method), detail, entry.amount, voided: entry.voidedAt)
        }
        return Data(output.utf8)
    }
}
