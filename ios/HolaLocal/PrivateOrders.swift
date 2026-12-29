import SwiftUI

// The draft lives above the three tabs, so going back to Saved does not erase it.
struct SavePrivateOrder: View {
    @EnvironmentObject var m: MarketStore
    @ObservedObject var draft: CounterDraft
    @State private var editing = false

    private var previous: CounterOrder? { m.usuals.first { $0.id == draft.origin } }
    var body: some View {
        if previous == nil && m.usuals.count >= CounterOrder.limit {
            Button { m.go(.favorites) } label: {
                Text(m.t("Ya tienes ocho pedidos. Borra uno en Guardados para hacer espacio.",
                         "All eight slots are in use. Remove an order in Saved to make space."))
                    .font(.footnote.bold()).frame(minHeight: 44)
            }
        } else {
            let current = previous?.lines == draft.ticket.lines && previous?.requests == draft.notes
            Button { editing = true } label: {
                Label(current ? m.t("Guardado en este iPhone", "Saved on this iPhone") :
                      (previous == nil ? m.t("Guardar para otra vez", "Save for next time") :
                          m.t("Actualizar mi pedido","Update saved order")),
                      systemImage: current ? "bookmark.fill" : "bookmark")
                .font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                .foregroundStyle(Color.lagoon)
            }.accessibilityIdentifier("save-counter")
            .sheet(isPresented: $editing) {
                NamePrivateOrder(draft: draft, previous: previous)
                    .presentationBackground(Color.paper).presentationDragIndicator(.visible)
            }
        }
    }
}

private struct NamePrivateOrder: View {
    @EnvironmentObject var m: MarketStore
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var draft: CounterDraft
    let previous: CounterOrder?
    @State private var label = ""
    @State private var failed = false
    @FocusState private var typing: Bool
    private var finalName: String {
        let trimmed = label.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? String((draft.entries.first?.label ?? "").prefix(52)) : trimmed
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                SheetTop(heading: m.t("Para otra vez", "For next time"))
                Text(m.t("Un nombre para recordar el puesto o el pedido", "A nickname for the stand or order"))
                    .font(.headline)
                TextField(draft.entries.first?.label ?? "", text: $label)
                    .padding(14).borderPaper(14).focused($typing).submitLabel(.done)
                    .onChange(of: label) { _, value in label = String(value.prefix(52)) }
                    .accessibilityLabel(m.t("Nombre opcional", "Optional nickname"))
                    .accessibilityIdentifier("order-nickname")
                Text(m.t("Guardamos el nombre, la fecha, los artículos, los precios y tus preferencias en este iPhone. El efectivo y la división de la cuenta se quedan fuera.",
                         "This iPhone will keep the name, date, items, prices and requests. Cash and the split are left out."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                Text(m.t("Abre Guardados para revisar los precios la próxima vez.",
                         "Next time, open Saved and check prices against the sign."))
                if !CounterOrder.validName(finalName, limit: 52) || failed {
                    Text(m.t("Escribe un nombre corto con letras o números.", "Use a short name with letters or digits."))
                        .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                }
                Button { store(in: previous?.id ?? UUID()) } label: {
                    LargeAction(label: previous == nil ? m.t("Guardar en el iPhone", "Save on this iPhone") :
                            m.t("Actualizar pedido", "Update this order"), symbol: "bookmark.fill")
                }
                .disabled(!CounterOrder.validName(finalName, limit: 52)).accessibilityIdentifier("save-local-order")
                if previous != nil && m.usuals.count < CounterOrder.limit {
                    Button { store(in: UUID()) } label: {
                        Text(m.t("Guardar como nuevo", "Save a new copy")).frame(maxWidth: .infinity,minHeight: 44)
                    }
                }
            }.padding(20).contentColumn().foregroundStyle(Color.ink)
        }.onAppear { label = previous?.name ?? "" }
        .scrollDismissesKeyboard(.interactively)
    }

    private func store(in id: UUID) {
        typing = false
        let record = CounterOrder(id: id, name: finalName, date: Date(),
                                  lines: draft.ticket.lines, requests: draft.notes)
        if m.savePrivateOrder(record) { draft.origin = record.id; dismiss() }
        else { failed = true }
    }
}

struct PrivateOrders: View {
    @EnvironmentObject var m: MarketStore
    @ObservedObject var draft: CounterDraft
    @State private var reviewing: CounterOrder?
    @State private var removing: CounterOrder?
    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(m.t("Mis pedidos", "My counter orders")).font(.display(24))
            Text(m.t("Solo en este iPhone. Revisa los precios del letrero antes de pedir.",
                     "Only on this iPhone. Check the sign for today’s prices before ordering."))
                .font(.footnote).foregroundStyle(Color.slate)
            ForEach(m.usuals) { order in
                HStack(spacing: 8) {
                    Button { reviewing = order } label: {
                        VStack(alignment: .leading, spacing: 7) {
                            Text(order.name).font(.headline)
                            Text(Regional.string(order.date,en: m.en) + " · $\(Ticket(lines:order.lines).total) MXN")
                                .font(.subheadline).foregroundStyle(Color.slate)
                            Label(m.t("Revisar precios", "Review prices"),systemImage: "arrow.clockwise")
                                .font(.footnote.bold()).foregroundStyle(Color.lagoon)
                        }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }.buttonStyle(.plain).multilineTextAlignment(.leading).accessibilityIdentifier("review-personal")
                    Button { removing = order } label: { Pebble(symbol: "trash",ink:.orangeInk) }
                        .accessibilityLabel(m.t("Eliminar ", "Delete ") + order.name)
                }.padding(14).borderPaper(16)
            }
        }
        .sheet(item: $reviewing) { order in
            PriceCheck(draft: draft, order: order) { m.go(.counter) }
                .presentationBackground(Color.paper).presentationDragIndicator(.visible)
        }
        .alert(m.t("¿Borrar el pedido guardado?", "Delete this saved order?"),
               isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
               presenting: removing) { order in
            Button(m.t("Eliminar","Delete"),role:.destructive) {
                m.removePrivateOrder(order.id)
                if draft.origin == order.id { draft.origin = nil }
            }
            Button(m.t("Cancelar","Cancel"),role:.cancel) {}
        } message: { order in Text(order.name) }
    }
}

private struct PriceCheck: View {
    @EnvironmentObject var m: MarketStore
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var draft: CounterDraft
    let order: CounterOrder
    let openCounter: () -> Void
    @State private var prices: [String]
    @State private var replace = false
    @FocusState private var priceIndex: Int?

    init(draft: CounterDraft, order: CounterOrder, openCounter: @escaping () -> Void) {
        self.draft = draft
        self.order = order
        self.openCounter = openCounter
        _prices = State(initialValue: order.lines.map { String($0.price) })
    }

    var body: some View {
        ScrollView {
            VStack(alignment:.leading, spacing:16) {
                SheetTop(heading: m.t("Revisar precios","Review prices"))
                Text(order.name).font(.display(24))
                Text(m.t("Estos precios son los que guardaste el ", "You saved these prices on ") +
                     Regional.string(order.date, en:m.en) + m.t(". Compara cada precio unitario con el letrero de hoy.",
                     ". Check each unit price against today’s sign."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                ForEach(order.lines.indices, id: \.self) { i in
                    priceRow(i)
                }
                ForEach(order.requests,id: \.self) { note in Text(note).font(.callout) }
                if let ticket = order.reviewed(prices) {
                    Text("$\(ticket.total) MXN").font(.display(30))
                    Text(m.t("El pedido guardado solo cambia si lo vuelves a guardar.",
                             "You can save changes separately after opening this order."))
                        .font(.footnote).foregroundStyle(Color.slate)
                    Button {
                        priceIndex = nil
                        if draft.hasChanges { replace = true } else { use(ticket) }
                    } label: {
                        LargeAction(label: m.t("Precios revisados · Continuar", "Prices checked · Continue"),symbol:"checkmark")
                    }.accessibilityIdentifier("accept-prices")
                } else {
                    Text(m.t("Escribe de 1 a 99999 pesos por artículo, sin centavos.",
                             "Enter 1 to 99999 whole pesos per item.")).foregroundStyle(Color.orangeInk)
                }
            }.padding(20).contentColumn().foregroundStyle(Color.ink)
        }
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(m.t("Listo","Done")) { priceIndex = nil }
            }
        }
        .alert(m.t("¿Reemplazar tu pedido actual?", "Replace your current draft?"),isPresented:$replace) {
            Button(m.t("Reemplazar","Replace"),role:.destructive) {
                if let ticket = order.reviewed(prices) { use(ticket) }
            }
            Button(m.t("Cancelar","Cancel"),role:.cancel) {}
        } message: {
            Text(m.t("Se borrará el borrador actual, incluido el efectivo.", "Your current draft and cash entry will be cleared."))
        }
    }

    private func priceRow(_ index: Int) -> some View {
        let row = order.lines[index]
        return VStack(alignment:.leading,spacing:9) {
            Text("\(row.quantity) × " + row.spanish).font(.headline)
            HStack {
                Text(m.t("Por unidad", "Unit price")).font(.subheadline)
                Spacer()
                Text("$")
                TextField("MXN",text:$prices[index]).keyboardType(.numberPad)
                    .multilineTextAlignment(.trailing).focused($priceIndex,equals:index)
                    .frame(maxWidth:90).padding(10).background(Color.paper,in:RoundedRectangle(cornerRadius:10))
                    .accessibilityLabel(m.t("Precio de ", "Price of ") + row.spanish)
                    .accessibilityIdentifier("check-price-\(index)")
                Text("MXN").font(.footnote.bold())
            }
        }.padding(14).borderPaper(16)
    }

    private func use(_ ticket: Ticket) {
        draft.start(ticket, from: order)
        dismiss()
        openCounter()
    }
}
