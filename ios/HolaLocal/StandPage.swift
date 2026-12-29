import SwiftUI

struct StandPage: View {
    @EnvironmentObject var m: MarketStore
    let standID: String
    @State private var amounts = [String: Int]()
    @State private var showingCard = false
    @State private var quote = [String: Int]()
    @State private var quotedNames = [String: String]()
    @State private var changed = false

    private var stand: Stand? { m.item(standID) }
    private var picks: Picks { m.tab == .nearby ? m.filter : Picks() }

    var body: some View {
        Group {
            if let stand {
                let ticket = Ticket(stand, amounts: amounts, now: m.now, online: m.online)
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        artwork(stand)
                        VStack(alignment: .leading, spacing: 14) {
                            SampleNotice(detail: true)
                            heading(stand)
                            location(stand)
                            DeliveryChoices(stand:stand)
                            if let order = m.orders[stand.id] { reorder(stand, order) }
                            if let budget = picks.budget,
                               let deal = budget.option(at: stand, query: picks.query, now: m.now, online: m.online) {
                                suggestion(deal, budget)
                            }
                            menu(stand)
                            if let alternate = picks.next(to: stand, in: m.list, at: m.now, online: m.online) {
                                Divider()
                                Text(m.t("Otra opción cerca","Another nearby option")).font(.display(23))
                                RowCard(stand: alternate, picks: picks)
                            }
                            if !stand.isExample {
                                Text(m.t("Menú revisado el ", "Menu checked ") + Regional.string(stand.verifiedAt, en: m.en))
                                    .font(.footnote).foregroundStyle(Color.slate)
                            }
                            Button {
                                m.overlay = .qr(m.config.link(english: m.en, stand: stand), stand.name)
                            } label: {
                                Label(m.t("Mostrar código QR","Show QR code"),systemImage: "qrcode").font(.headline)
                                    .frame(maxWidth: .infinity, minHeight: 46)
                            }
                        }.padding(.horizontal, 20)
                    }
                    .contentColumn().padding(.bottom, 20)
                }
                .refreshable { await m.refresh(force: true) }
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if !amounts.isEmpty { checkout(stand, ticket: ticket) }
                }
                .onChange(of: stand) { _, new in
                    let selection = Ticket(new, amounts: amounts, now: m.now, online: m.online)
                    if !amounts.isEmpty && (selection.unavailable || selection.lines.contains(where: { quote[$0.id] != $0.price || quotedNames[$0.id] != $0.spanish })) {
                        changed = true
                        showingCard = false
                    }
                }
                .sheet(isPresented: $showingCard) {
                    StandTicket(standID: stand.id, amounts: amounts, confirmedPrices: quote, names: quotedNames)
                        .presentationBackground(Color.paper).presentationDragIndicator(.visible)
                }
                .onAppear {
                    #if DEBUG
                    if ProcessInfo.processInfo.environment["HOLA_SCENE"]?.contains("ticket") == true {
                        amounts = ["pastor": 2, "jamaica": 2]
                        quote = ["pastor": 75, "jamaica": 25]
                        quotedNames = Dictionary(uniqueKeysWithValues: stand.items.map { ($0.id, $0.name.es) })
                        showingCard = true
                    }
                    #endif
                }
            } else { MissingView() }
        }
        .foregroundStyle(Color.ink)
        .background(Color.paper.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
    }

    func artwork(_ stand: Stand) -> some View {
        Artwork(name: stand.art)
            .aspectRatio(1.86, contentMode: .fit)
            .overlay(alignment: .top) {
                HStack {
                    Button { m.path.removeAll() } label: { Pebble(symbol: "chevron.left") }
                        .accessibilityLabel(m.t("Volver","Back"))
                    Spacer()
                    ShareLink(item: m.config.link(english: m.en, stand: stand)) {
                        Pebble(symbol: "square.and.arrow.up")
                    }.accessibilityLabel(m.t("Compartir menú","Share menu"))
                    ItemHeart(stand: stand)
                }.buttonStyle(.plain).padding(.horizontal, 16).padding(.top, 12)
            }
            .overlay(alignment: .bottomLeading) { StatusBadge(stand: stand).padding(15) }
    }

    func heading(_ stand: Stand) -> some View {
        let state = stand.state(at: m.now, online: m.online)
        return VStack(alignment: .leading, spacing: 7) {
            Text(stand.name).font(.display(31)).accessibilityAddTraits(.isHeader)
            Text(stand.tagline.text(m.en)).font(.subheadline).foregroundStyle(Color.slate)
            if state == .scheduledClosed {
                Text(m.t("Horario especial de hoy · Hora de Playa","Today’s special hours · Playa time")).font(.footnote.bold())
            } else if state != .unknown {
                let clock = Regional.string(stand.updatedAt, en: m.en, clock: true)
                Text((stand.isExample ? m.t("Simulación", "Simulated update") : m.t("El negocio actualizó", "Owner update")) + " · " + clock)
                    .font(.footnote.weight(.medium)).foregroundStyle(Color.lagoon)
            } else {
                Text(m.t("Sin confirmación reciente. Pregunta antes de ir.","No recent update. Check before making the trip."))
                    .font(.footnote.weight(.semibold)).foregroundStyle(Color.orangeInk)
            }
            if state.paused {
                Text(m.t("Este negocio está en pausa. Revisa el menú o prueba otra opción.",
                         "This place is on pause. Browse the menu or try another option."))
                    .font(.callout.weight(.semibold)).padding(13)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.sand, in: RoundedRectangle(cornerRadius: 14))
            }
        }
    }

    func location(_ stand: Stand) -> some View {
        let payment = stand.payments.map { kind -> String in
            switch kind {
            case "cash": return m.t("Efectivo","Cash")
            case "card": return m.t("Tarjeta","Card")
            default: return m.t("Transferencia","Bank transfer")
            }
        }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 10) {
            iconRow("mappin.and.ellipse", stand.landmark.text(m.en))
            let schedule = stand.schedule(at: m.now)
            ForEach(schedule) { special in
                iconRow("calendar", special.description(at: m.now, en: m.en)).fontWeight(.semibold)
            }
            iconRow("clock", (schedule.isEmpty ? "" : m.t("Horario habitual · ","Regular hours · ")) + stand.hours.text(m.en))
            iconRow("wallet.bifold", payment)
            if let url = stand.mapURL(at: m.now, online: m.online) {
                Link(destination: url) {
                    Label(m.t("Cómo llegar","Directions"), systemImage: "arrow.triangle.turn.up.right.diamond.fill")
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon).frame(minHeight: 42)
                }
            }
        }.padding(14).frame(maxWidth: .infinity, alignment: .leading).borderPaper(16)
    }

    func iconRow(_ icon: String, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: icon).foregroundStyle(Color.lagoon).frame(width: 22)
            Text(text).fixedSize(horizontal: false, vertical: true)
        }.font(.subheadline)
    }

    func reorder(_ stand: Stand, _ saved: SavedOrder) -> some View {
        let cart = Ticket(stand, amounts: saved.amounts, now: m.now, online: m.online)
        let priceChange = cart.lines.contains { saved.prices[$0.id] != $0.price || saved.names?[$0.id] != $0.spanish }
        return VStack(alignment: .leading, spacing: 9) {
            Text(m.t("Tu pedido guardado","Your saved order")).font(.headline)
            if !cart.ready {
                Text(m.t("Ya no está todo disponible.","Some items are unavailable.")).font(.callout)
            } else {
                Text(cart.lines.map { "\($0.quantity) × \($0.spanish)" }.joined(separator: " · ")).font(.subheadline)
                if priceChange { Text(m.t("Cambió el menú. Revisa los artículos y el total.","The menu changed. Check the items and total.")).font(.footnote.bold()) }
                Button {
                    quote = Dictionary(uniqueKeysWithValues: cart.lines.map { ($0.id, $0.price) })
                    quotedNames = Dictionary(uniqueKeysWithValues: cart.lines.map { ($0.id, $0.spanish) })
                    amounts = saved.amounts
                    changed = false
                } label: {
                    Text(m.t("Usar pedido","Use this order") + " · $\(cart.total) MXN").font(.headline)
                        .frame(minHeight: 44).foregroundStyle(Color.lagoon)
                }
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
          .background(Color.leaf, in: RoundedRectangle(cornerRadius: 17))
    }

    func suggestion(_ item: Product, _ budget: Budget) -> some View {
        let price = item.price * budget.people
        return VStack(alignment: .leading, spacing: 8) {
            Text(m.t("Con tu presupuesto","Within your budget")).font(.headline)
            Text("\(budget.people) × \(item.name.text(m.en)) · $\(price) MXN").font(.subheadline)
            Button {
                amounts = [item.id: budget.people]
                quote = [item.id: item.price]
                quotedNames = [item.id: item.name.es]
                changed = false
            } label: {
                Label(m.t("Elegir esta opción","Use this option"), systemImage: "checkmark.circle")
                    .font(.headline).frame(minHeight: 44)
            }.accessibilityIdentifier("pick-meals")
        }.padding(14).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.mango, in: RoundedRectangle(cornerRadius: 16))
    }

    func menu(_ stand: Stand) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text(stand.laundry ? m.t("Servicios","Services") : m.t("Menú","Menu")).font(.display(26))
                Spacer()
                Text("MXN").font(.caption.bold()).tracking(1.4).foregroundStyle(Color.slate)
            }.padding(.top, 4)
            ForEach(stand.items) { product in
                if product.id != stand.items.first?.id { Divider() }
                VStack(alignment: .leading, spacing: 7) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(product.name.text(m.en)).font(.headline).fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        Text("$\(product.price)").font(.headline.monospacedDigit())
                    }
                    if m.en && product.name.en != product.name.es {
                        Text(product.name.es).italic().font(.footnote).foregroundStyle(Color.lagoon)
                    }
                    Text(product.detail.text(m.en)).font(.subheadline).foregroundStyle(Color.slate)
                        .fixedSize(horizontal: false, vertical: true)
                    if !stand.state(at: m.now, online: m.online).paused {
                        HStack {
                            if stand.serves(product, at: m.now, online: m.online) {
                                if let qty = amounts[product.id] {
                                    Text("$\(qty * product.price) MXN").font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                                } else {
                                    Text(m.t("Agregar","Add item")).font(.footnote.weight(.semibold)).foregroundStyle(Color.slate)
                                }
                                Spacer()
                                StepperPill(name: product.name.text(m.en), value: amount(for: product))
                            } else {
                                Text(m.t("Agotado","Sold out")).font(.subheadline.bold()).foregroundStyle(Color.orangeInk)
                            }
                        }
                    }
                }
            }
        }
    }

    func amount(for product: Product) -> Binding<Int> {
        Binding(get: { amounts[product.id, default: 0] }, set: { value in
            amounts[product.id] = value == 0 ? nil : value
            quote[product.id] = value == 0 ? nil : product.price
            quotedNames[product.id] = value == 0 ? nil : product.name.es
            if amounts.isEmpty { changed = false }
        })
    }

    func checkout(_ stand: Stand, ticket: Ticket) -> some View {
        VStack(spacing: 9) {
            if changed || !ticket.ready {
                Text(m.t("Cambió el menú. Vuelve a elegir para confirmar.", "Menu changed. Please choose again."))
                    .font(.subheadline.bold())
                Button(m.t("Vaciar pedido","Clear order")) { amounts = [:]; quote = [:]; quotedNames = [:]; changed = false }
                    .frame(minHeight: 44)
            } else {
                if let budget = picks.budget {
                    let left = budget.pesos - ticket.total
                    Text(left < 0 ? m.t("$\(-left) MXN sobre el presupuesto","$\(-left) MXN over budget") :
                            m.t("Quedan $\(left) MXN","$\(left) MXN left"))
                        .font(.footnote.bold()).foregroundStyle(left < 0 ? Color.orangeInk : Color.lagoon)
                }
                Button {
                    m.now = Date()
                    showingCard = true
                } label: {
                    LargeAction(label: m.t("Mostrar en español", "Show in Spanish") + "  ·  $\(ticket.total) MXN", symbol: "text.bubble")
                }.accessibilityIdentifier("show-ticket")
            }
        }.padding(.horizontal, 18).padding(.vertical, 10).contentColumn()
            .background(Color.cream.ignoresSafeArea(edges: .bottom)).overlay(alignment:.top) { Divider() }
    }
}

struct StandTicket: View {
    @EnvironmentObject var m: MarketStore
    let standID: String
    let amounts: [String: Int]
    let confirmedPrices: [String: Int]
    let names: [String: String]

    var body: some View {
        if let stand = m.item(standID) {
            let t = Ticket(stand, amounts: amounts, now: m.now, online: m.online)
            if t.ready && t.lines.allSatisfy({ confirmedPrices[$0.id] == $0.price && names[$0.id] == $0.spanish }) {
                ShowTicket(ticket: t, stand: stand, notes: [], amounts: amounts)
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    SheetTop(heading: m.t("El menú cambió","Menu changed"))
                    Text(m.t("Revisa los precios y lo que queda antes de pedir.","Check current prices and availability before ordering."))
                    Spacer()
                }.padding(24)
            }
        } else { MissingView(compact: true) }
    }
}

struct ShowTicket: View {
    @EnvironmentObject var m: MarketStore
    let ticket: Ticket
    let stand: Stand?
    var notes: [String]
    var amounts: [String: Int] = [:]
    @State private var takeaway = false
    @State private var copied = false

    var body: some View {
        let service = stand?.laundry == true
        let sample = stand?.isExample == true
        let text = ticket.text(name: stand?.name, example: sample, service: service, takeaway: takeaway, notes: notes)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                SheetTop(heading: m.t("En el mostrador","At the counter"))
                if !service {
                    Picker(m.t("Dónde comer","Where to eat"), selection: $takeaway) {
                        Text(m.t("Para comer aquí","Eat here")).tag(false)
                        Text(m.t("Para llevar","To go")).tag(true)
                    }.pickerStyle(.segmented).onChange(of: takeaway) { _,_ in copied = false }
                }
                VStack(alignment: .leading, spacing: 16) {
                    if sample {
                        Text("EJEMPLO · SIN PEDIDO REAL").font(.caption.bold()).tracking(0.7).foregroundStyle(Color.orangeInk)
                    }
                    if let stand { Text(stand.name).font(.subheadline.bold()).foregroundStyle(Color.lagoon) }
                    Text(service ? "¿Me confirma estos servicios?" :
                            (takeaway ? "Para llevar, por favor" : "Para comer aquí, por favor"))
                        .font(.display(25)).fixedSize(horizontal: false, vertical: true)
                    ForEach(ticket.lines) { line in
                        HStack(alignment: .firstTextBaseline, spacing: 9) {
                            Text("\(line.quantity)×").font(.title2.bold()).foregroundStyle(Color.lagoon)
                            Text(line.spanish).font(.title3.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 1)
                            Text("$\(line.subtotal)").font(.headline.monospacedDigit())
                        }
                    }
                    ForEach(notes,id:\.self) { note in Text(note).font(.headline) }
                    Divider()
                    HStack(alignment: .firstTextBaseline) {
                        Text("Total").font(.headline)
                        Spacer()
                        Text("$\(ticket.total) MXN").font(.display(26)).minimumScaleFactor(0.7).lineLimit(1)
                    }
                    Text("¿Me confirma el precio y la disponibilidad? ¡Gracias!").font(.subheadline)
                }.padding(20).frame(maxWidth: .infinity,alignment: .leading).borderPaper(20)
                    .accessibilityElement(children: .combine).accessibilityLabel(text).accessibilityIdentifier("order-card")
                    .environment(\.locale, Locale(identifier: "es_MX"))
                Text(m.t("Muéstralo al negocio. No se ha enviado nada.","Show this to the vendor. Nothing has been sent."))
                    .font(.callout).foregroundStyle(Color.slate)
                if let stand {
                    let requestText = text + (takeaway && !service ? "\n¿A qué hora puedo pasar a recogerlo?" : "")
                    if let link = stand.messageURL(requestText,at: m.now,online:m.online) {
                        VerifiedExternal(stand:stand,destination:link,platform:"WhatsApp")
                    }
                    let previous = m.orders[stand.id]
                    let saved = previous?.amounts == amounts && ticket.lines.allSatisfy {
                        previous?.prices[$0.id] == $0.price && previous?.names?[$0.id] == $0.spanish
                    }
                    Button {
                        if saved { m.forget(stand.id) } else { m.remember(stand,amounts:amounts) }
                    } label: {
                        LargeAction(label: saved ? m.t("Pedido guardado","Order saved") : m.t("Guardar para repetir","Save for next time"),
                                    symbol: saved ? "bookmark.fill" : "bookmark", tint: .mango)
                    }.accessibilityIdentifier("save-order")
                }
                Button {
                    UIPasteboard.general.string = text
                    copied = true
                } label: {
                    Label(copied ? m.t("Copiado","Copied") : m.t("Copiar en español","Copy in Spanish"), systemImage: copied ? "checkmark" : "doc.on.doc")
                        .font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                }
            }.padding(20).contentColumn().foregroundStyle(Color.ink)
        }
    }
}

struct MissingView: View {
    @EnvironmentObject var m: MarketStore
    @Environment(\.dismiss) private var dismiss
    var compact = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if compact { SheetTop(heading: "Hola Local") }
            Image(systemName: "storefront").font(.largeTitle)
            Text(m.t("Menú no disponible","Menu unavailable")).font(.display(27))
            Text(m.t("El negocio pudo retirarlo o falta una nueva confirmación. Comprueba tu conexión.",
                     "The vendor may have removed the page or it needs a fresh check. Check your connection."))
            Button { if compact { dismiss() }; m.go(.nearby) } label: {
                LargeAction(label: m.t("Ver otras opciones","See other options"))
            }
        }.padding(22).foregroundStyle(Color.ink).contentColumn()
    }
}
