import SwiftUI

private struct SalesMoneyField: View {
    let title: String
    let identifier: String
    let english: Bool
    @Binding var text: String
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.headline)
            HStack(spacing: 8) {
                Text("$")
                TextField("0.00", text: $text)
                    .keyboardType(.decimalPad)
                    .focused($focused)
                    .accessibilityLabel(Text(verbatim: title))
                    .accessibilityIdentifier(identifier)
                Text("MXN").font(.subheadline.bold()).foregroundStyle(Color.slate)
            }.font(.title2.monospacedDigit().bold()).padding(15).borderPaper(15)
            if !text.isEmpty && SalesMoney.parse(text) == nil {
                Text(english ? "Use up to 8 digits and 2 decimal places, without thousands separators." :
                        "Usa hasta 8 dígitos y 2 decimales, sin separadores de miles.")
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
            }
        }
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                if focused {
                    Spacer()
                    Button(english ? "Done" : "Listo") { focused = false }
                        .accessibilityIdentifier("sales-keyboard-done")
                }
            }
        }
    }
}

private struct SalesMethods: View {
    @Binding var selected: String
    let english: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let t = SalesCopy(english: english)
        let count = typeSize.isAccessibilitySize ? 1 : 3
        VStack(alignment: .leading, spacing: 8) {
            Text(t("Forma de pago", "Payment method")).font(.headline)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 7), count: count), spacing: 7) {
                ForEach(SalesCopy.methods, id: \.self) { method in
                    let chosen = selected == method
                    Button { selected = method } label: {
                        Text(t.method(method)).font(.footnote.bold()).multilineTextAlignment(.center)
                            .minimumScaleFactor(0.85).lineLimit(2)
                            .padding(.horizontal, 2).padding(.vertical, 8)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .foregroundStyle(chosen ? Color.cream : Color.ink)
                            .background(chosen ? Color.lagoon : Color.cream, in: RoundedRectangle(cornerRadius: 13))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(chosen ? [.isSelected] : [])
                    .accessibilityIdentifier("sales-method-" + method)
                }
            }
        }
    }
}

struct SalesOpening: View {
    let english: Bool
    let submit: ([String: Any]) -> Void
    @State private var amount = ""

    private var opening: Int? { amount.isEmpty ? 0 : SalesMoney.parse(amount) }

    var body: some View {
        let t = SalesCopy(english: english)
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                Text(t("Abrir turno", "Open shift")).font(.display(30))
                Text(t("Anota el efectivo que hay en caja antes de la primera venta. Si empiezas sin efectivo, déjalo en cero.",
                       "Enter the cash in the drawer before the first sale. Leave it at zero if there’s none."))
                    .font(.callout).foregroundStyle(Color.slate)
                SalesMoneyField(title: t("Fondo inicial", "Opening cash"), identifier: "sales-opening",
                                english: english, text: $amount)
                Button {
                    if let opening { submit(["op": "open", "opening": opening]) }
                } label: {
                    LargeAction(label: t("Abrir turno", "Open shift") + " · " + SalesMoney.show(opening ?? 0),
                                symbol: "banknote")
                }
                .buttonStyle(.plain).disabled(opening == nil).opacity(opening == nil ? 0.5 : 1)
                .accessibilityIdentifier("sales-open-save")
            }.padding(18).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
    }
}

struct SalesExpense: View {
    let english: Bool
    let submit: ([String: Any]) -> Void
    @State private var amount = ""
    @State private var method = "cash"
    @State private var category = ""
    @Environment(\.dynamicTypeSize) private var typeSize

    private var cents: Int { SalesMoney.parse(amount) ?? 0 }
    private var ready: Bool { cents > 0 && SalesCopy.categories.contains(category) }

    var body: some View {
        let t = SalesCopy(english: english)
        let count = typeSize.isAccessibilitySize ? 1 : 2
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(t("Registrar gasto", "Record expense")).font(.display(30))
                Text(t("Anota un gasto que ya pagaste.", "Enter an expense you already paid."))
                    .font(.callout).foregroundStyle(Color.slate)
                SalesMoneyField(title: t("Importe", "Amount"), identifier: "sales-amount",
                                english: english, text: $amount)
                if SalesMoney.parse(amount) == 0 {
                    Text(t("El gasto debe ser mayor a cero.", "The expense must be greater than zero."))
                        .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                }
                SalesMethods(selected: $method, english: english)
                Text(t("Categoría", "Category")).font(.headline)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: count), spacing: 8) {
                    ForEach(SalesCopy.categories, id: \.self) { key in
                        let selected = key == category
                        Button { category = key } label: {
                            Text(t.category(key)).font(.subheadline.bold())
                                .multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true)
                                .padding(8).frame(maxWidth: .infinity, minHeight: 48)
                                .foregroundStyle(Color.ink)
                                .background(selected ? Color.mango : Color.cream, in: RoundedRectangle(cornerRadius: 13))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityAddTraits(selected ? [.isSelected] : [])
                        .accessibilityIdentifier("sales-category-" + key)
                    }
                }
                Button {
                    guard ready else { return }
                    submit(["op": "expense", "method": method, "category": category, "amount": cents])
                } label: {
                    LargeAction(label: t("Guardar gasto", "Save expense") + " · " + SalesMoney.show(cents),
                                symbol: "checkmark")
                }
                .buttonStyle(.plain).disabled(!ready).opacity(ready ? 1 : 0.5)
                .accessibilityIdentifier("sales-expense-save")
            }.padding(18).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
    }
}

struct SalesClosing: View {
    let shift: SalesShift
    let english: Bool
    let submit: ([String: Any]) -> Void
    @State private var count = ""
    private var cents: Int? { SalesMoney.parse(count) }
    private var valid: Bool { count.isEmpty || cents != nil }

    var body: some View {
        let t = SalesCopy(english: english)
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                Text(t("Cerrar turno", "Close shift")).font(.display(30))
                SalesSummary(shift: shift, english: english)
                SalesMoneyField(title: t("Efectivo contado · Opcional", "Counted cash · Optional"),
                                identifier: "sales-counted", english: english, text: $count)
                if let cents {
                    let diff = cents - shift.expected
                    Text(verbatim: t("Diferencia", "Difference") + " · " + SalesMoney.show(diff))
                        .font(.headline.monospacedDigit()).foregroundStyle(diff == 0 ? Color.lagoon : Color.orangeInk)
                        .accessibilityIdentifier("sales-difference")
                }
                Text(t("Al cerrar, ya no podrás anular movimientos de este turno. Revisa los importes antes de confirmar.",
                       "After closing, you can no longer void entries for this shift. Check the amounts before confirming."))
                    .font(.callout).fixedSize(horizontal: false, vertical: true)
                    .padding(14).background(Color.sand, in: RoundedRectangle(cornerRadius: 16))
                Button {
                    guard valid else { return }
                    var record: [String: Any] = ["op": "close", "counted": NSNull()]
                    if let cents { record["counted"] = cents }
                    submit(record)
                } label: {
                    LargeAction(label: t("Confirmar cierre", "Confirm close"), symbol: "checkmark")
                }
                .buttonStyle(.plain).disabled(!valid).opacity(valid ? 1 : 0.5)
                .accessibilityIdentifier("sales-close-save")
            }.padding(18).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
    }
}

struct SalesVoid: View {
    let entry: SalesEntry
    let english: Bool
    let confirm: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let t = SalesCopy(english: english)
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                Text(t("¿Anular movimiento?", "Void this entry?")).font(.display(30))
                SalesEntryDetail(entry: entry, english: english).padding(16).borderPaper(16)
                Text(t("El movimiento quedará marcado como anulado y se quitará de los totales. Esto no hace una devolución.",
                       "The entry will be marked void and excluded from totals. This does not issue a refund."))
                    .font(.callout)
                Button(role: .destructive, action: confirm) {
                    LargeAction(label: t("Anular movimiento", "Void entry"),
                                symbol: "arrow.uturn.backward", tint: .orangeInk)
                }.accessibilityIdentifier("sales-confirm-void")
                Button(t("Cancelar", "Cancel")) { dismiss() }
                    .font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                    .accessibilityIdentifier("sales-cancel-void")
            }.padding(18).contentColumn()
        }
    }
}

struct SalesSale: View {
    let profile: SetupProfile
    let english: Bool
    let submit: ([String: Any]) -> Void
    @State private var quantities = [String: Int]()
    @State private var method = "cash"
    @State private var tendered = ""
    @State private var query = ""
    @State private var selectedOnly = false
    @FocusState private var searching: Bool

    private var t: SalesCopy { SalesCopy(english: english) }
    private var cart: SalesCart { SalesCart(items: profile.items, quantities: quantities) }
    private var cashGiven: Bool { method == "cash" && !tendered.isEmpty }
    private var change: Int? {
        guard cashGiven, let cents = SalesMoney.parse(tendered) else { return nil }
        return cents - cart.total
    }
    private var ready: Bool {
        cart.sale(method: method) != nil && (!cashGiven || (change ?? -1) >= 0)
    }
    private var matches: [Product] {
        if selectedOnly { return profile.items.filter { quantities[$0.id] != nil } }
        let words = query.terms
        guard !words.isEmpty else { return profile.items }
        return profile.items.filter { item in
            let name = [item.name.es, item.name.en, item.detail.es, item.detail.en].joined(separator: " ").folded
            return words.allSatisfy { name.contains($0) }
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(t("Registrar venta", "Record sale")).font(.display(30))
                Text(t("Agrega lo que ya cobraste. Este registro no cobra al cliente.",
                       "Add items already paid for. This record won’t charge the customer."))
                    .font(.callout).foregroundStyle(Color.slate)
                SalesMethods(selected: $method, english: english)
                    .onChange(of: method) { _, next in if next != "cash" { tendered = "" } }
                if method == "cash" {
                    SalesMoneyField(title: t("Efectivo recibido · Opcional", "Cash received · Optional"),
                                    identifier: "sales-tendered", english: english, text: $tendered)
                }
                if selectedOnly {
                    Text(t("Productos de esta venta", "Items in this sale"))
                        .font(.headline).accessibilityAddTraits(.isHeader)
                } else if profile.items.count > 6 { search }
                let products = matches
                if products.isEmpty {
                    Text(t("Sin coincidencias. Prueba otra palabra.", "No matches. Try a different word."))
                        .font(.callout).foregroundStyle(Color.slate)
                }
                LazyVStack(spacing: 10) {
                    ForEach(products) { item in
                        SalesProduct(item: item, count: quantities[item.id] ?? 0, english: english) { delta in
                            searching = false
                            let count = (quantities[item.id] ?? 0) + delta
                            if count == 0 { quantities.removeValue(forKey: item.id) }
                            else if (1...99).contains(count) { quantities[item.id] = count }
                            if quantities.isEmpty { selectedOnly = false }
                        }
                    }
                }
            }.padding(18).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom, spacing: 0) { saveBar }
    }

    private var search: some View {
        HStack {
            Image(systemName: "magnifyingglass").foregroundStyle(Color.slate)
            TextField(t("Buscar producto", "Find item"), text: $query)
                .autocorrectionDisabled().focused($searching).submitLabel(.done)
                .accessibilityIdentifier("sales-search")
            if !query.isEmpty {
                Button {
                    query = ""
                    searching = false
                } label: {
                    Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44)
                }.accessibilityLabel(t("Borrar búsqueda", "Clear search"))
            }
        }.padding(.horizontal, 14).frame(minHeight: 48).borderPaper(15)
    }

    private var saveBar: some View {
        let total = cart.total
        let count = quantities.values.reduce(0, +)
        return VStack(alignment: .leading, spacing: 7) {
            if total > SalesMoney.maximum {
                Text(t("La venta supera $99,999,999.99 MXN.", "This sale exceeds $99,999,999.99 MXN."))
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
            } else if let change, total > 0 {
                let title = change < 0 ? t("Faltan ", "Short by ") : t("Cambio ", "Change ")
                Text(verbatim: title + SalesMoney.show(abs(change)))
                    .font(.headline.monospacedDigit())
                    .foregroundStyle(change < 0 ? Color.orangeInk : Color.lagoon)
                    .accessibilityIdentifier("sales-change")
            }
            if count > 0 {
                HStack(spacing: 12) {
                    Text(verbatim: t.method(method) + " · " + t("Cantidad ", "Qty ") + String(count))
                        .font(.footnote.bold()).foregroundStyle(Color.slate)
                        .accessibilityIdentifier("sales-quantity")
                    Spacer(minLength: 0)
                    if profile.items.count > 6 {
                        Button {
                            searching = false
                            query = ""
                            selectedOnly.toggle()
                        } label: {
                            Text(selectedOnly ? t("Ver todo", "Show all") : t("Ver selección", "Selected items"))
                                .font(.subheadline.bold()).foregroundStyle(Color.lagoon).frame(minHeight: 44)
                        }
                        .accessibilityIdentifier("sales-filter-selected")
                        .accessibilityAddTraits(selectedOnly ? [.isSelected] : [])
                    }
                }
            }
            Button {
                guard ready, let record = cart.sale(method: method) else { return }
                submit(record)
            } label: {
                LargeAction(label: t("Guardar venta", "Save sale") + " · " + SalesMoney.show(total),
                            symbol: "checkmark")
            }
            .buttonStyle(.plain).disabled(!ready).opacity(ready ? 1 : 0.5)
            .accessibilityIdentifier("sales-sale-save")
        }
        .padding(.horizontal, 18).padding(.vertical, 10).contentColumn()
        .background(Color.cream.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Divider() }
    }
}

private struct SalesProduct: View {
    let item: Product
    let count: Int
    let english: Bool
    let adjust: (Int) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    private var t: SalesCopy { SalesCopy(english: english) }

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 9)) :
            AnyLayout(HStackLayout(spacing: 8))
        layout {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: item.name.text(english)).font(.headline)
                Text(verbatim: item.detail.text(english)).font(.footnote).foregroundStyle(Color.slate)
                let price = SalesMoney.show(item.price * 100)
                let subtotal = count > 1 ? " × \(count) = " + SalesMoney.show(item.price * 100 * count) : ""
                Text(verbatim: price + subtotal).font(.subheadline.monospacedDigit().bold())
                    .foregroundStyle(Color.lagoon)
            }.frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 4) {
                Button { adjust(-1) } label: { Pebble(symbol: "minus", shade: .paper) }
                    .disabled(count == 0).opacity(count == 0 ? 0.4 : 1)
                    .accessibilityLabel(t("Quitar uno de ", "Remove one ") + item.name.text(english))
                    .accessibilityIdentifier("sales-minus-" + item.id)
                Text(verbatim: String(count)).font(.headline.monospacedDigit()).frame(minWidth: 25)
                    .accessibilityLabel(t("Cantidad ", "Quantity ") + String(count))
                Button { adjust(1) } label: { Pebble(symbol: "plus", shade: .mango) }
                    .disabled(count == 99).opacity(count == 99 ? 0.4 : 1)
                    .accessibilityLabel(t("Agregar uno de ", "Add one ") + item.name.text(english))
                    .accessibilityIdentifier("sales-plus-" + item.id)
            }.buttonStyle(.plain).fixedSize()
        }
        .padding(13).borderPaper(16)
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(count > 0 ? Color.lagoon : .clear, lineWidth: 2))
    }
}
