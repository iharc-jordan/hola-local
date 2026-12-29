import SwiftUI
import UIKit

// The parent owns navigation, draft storage and consent. Nothing in this editor
// opens a link or submits data. Review always receives the normalized binding.
struct StandSetup: View {
    @EnvironmentObject private var m: MarketStore
    @Binding var profile: SetupProfile
    let onReview: () -> Void

    init(profile: Binding<SetupProfile>, onReview: @escaping () -> Void) {
        _profile = profile
        self.onReview = onReview
    }

    @State private var step = 1
    @State private var error: SetupProblem?
    @State private var selected: String?
    @State private var removing: String?
    @State private var priceText = [String: String]()
    @State private var translations = false
    @State private var showContacts = false
    @State private var checkedContacts = false
    @FocusState private var focus: String?

    private var service: Bool { profile.kind == "laundry" }
    private var activeID: String? { selected ?? profile.items.first?.id }
    private var hasContact: Bool {
        [profile.whatsapp, profile.mapsUrl].contains { value in
            !(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    heading.id("top")
                    if step == 1 { business }
                    else if step == 2 { products(proxy) }
                    else { visiting }
                }
                .padding(.horizontal, 18).padding(.vertical, 16).contentColumn()
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom, spacing: 0) { controls(proxy) }
        }
        .background(Color.paper.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .tint(.lagoon)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(m.t("Listo", "Done")) { focus = nil }.accessibilityIdentifier("setup-done")
            }
        }
        .onAppear { if hasContact { showContacts = true } }
        .onChange(of: profile) { _, _ in error = nil }
        .onChange(of: profile.whatsapp) { _, _ in checkedContacts = false }
        .onChange(of: profile.mapsUrl) { _, _ in checkedContacts = false }
        .confirmationDialog(m.t("¿Quitar este artículo?", "Remove this item?"),
                            isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible, presenting: removing) { id in
            Button(m.t("Quitar", "Remove"), role: .destructive) { remove(id) }
            Button(m.t("Cancelar", "Cancel"), role: .cancel) {}
        }
    }

    private var heading: some View {
        let titles = [m.t("Tu negocio", "Your business"),
                      service ? m.t("Tus servicios", "Your services") : m.t("Tu menú", "Your menu"),
                      m.t("Para visitarte", "Planning a visit")]
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Text(m.t("PASO \(step) DE 3", "STEP \(step) OF 3"))
                    .font(.caption.bold()).tracking(1.1).foregroundStyle(Color.lagoon)
                HStack(spacing: 5) {
                    ForEach(1...3, id: \.self) { i in
                        Capsule().fill(i <= step ? Color.lagoon : Color.edge).frame(height: 5)
                    }
                }.accessibilityHidden(true)
            }
            Text(titles[step - 1]).font(.display(31)).accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("setup-step-\(step)")
        }
    }

    private func controls(_ proxy: ScrollViewProxy) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if let error {
                Label(error.message.text(m.en), systemImage: "exclamationmark.circle.fill")
                    .font(.footnote.weight(.semibold)).foregroundStyle(Color.orangeInk)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("setup-error")
            }
            HStack(spacing: 12) {
                if step > 1 {
                    Button {
                        focus = nil
                        error = nil
                        step -= 1
                        reveal("top", proxy)
                    } label: { Pebble(symbol: "chevron.left", shade: .leaf) }
                    .accessibilityLabel(m.t("Paso anterior", "Previous step"))
                    .accessibilityIdentifier("setup-back")
                }
                if step == 2 && profile.items.count < 60 {
                    quickAdd(proxy)
                }
                Button { advance(proxy) } label: {
                    LargeAction(label: step == 3 ? m.t("Revisar ficha", "Review listing") :
                                    m.t("Continuar", "Continue"), symbol: step == 3 ? "eye" : "arrow.right")
                }
                .accessibilityIdentifier(step == 3 ? "setup-review" : "setup-next")
            }.buttonStyle(.plain)
        }
        .padding(.horizontal, 18).padding(.vertical, 10).contentColumn()
        .background(Color.cream.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Divider() }
    }

    // Keep another item within reach when the numeric keyboard covers the list.
    private func quickAdd(_ proxy: ScrollViewProxy) -> some View {
        Menu {
            ForEach(SetupPreset.list(profile.kind)) { preset in
                Button(preset.name.text(m.en)) { add(preset, proxy) }
            }
            Button(m.t("Otro artículo", "Custom item")) { add(nil, proxy) }
        } label: { Pebble(symbol: "plus", shade: .mango) }
        .accessibilityLabel(m.t("Agregar otro artículo", "Add another item"))
        .accessibilityIdentifier("setup-quick-add")
    }

    private func reveal(_ key: String, _ proxy: ScrollViewProxy, typing: Bool = false) {
        // Wait for a newly selected step or expanded product to lay out its fields.
        DispatchQueue.main.async {
            proxy.scrollTo(key, anchor: .top)
            if typing { focus = key }
        }
    }

    private func advance(_ proxy: ScrollViewProxy) {
        focus = nil
        if let issue = profile.problem, issue.step <= step {
            error = issue
            step = issue.step
            if let i = issue.item, profile.items.indices.contains(i) { selected = profile.items[i].id }
            if issue.field.hasSuffix("-en") { translations = true }
            if ["whatsapp", "maps"].contains(issue.field) { showContacts = true }
            let group = ["identity", "category", "products", "payments"].contains(issue.field)
            reveal(issue.field, proxy, typing: !group)
        } else if step < 3 {
            error = nil
            step += 1
            reveal("top", proxy)
        } else if hasContact && !checkedContacts {
            showContacts = true
            error = SetupProblem(3, "confirm", "Confirma los datos públicos con el negocio o bórralos.",
                                 "Check the public contact details with the business or remove them.")
            reveal("confirm", proxy)
        } else {
            error = nil
            profile = profile.normalized
            onReview()
        }
    }

    private func field(_ key: String, _ title: String, _ value: Binding<String>,
                       _ example: String, keyboard: UIKeyboardType = .default) -> some View {
        let invalid = error?.field == key
        return VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.subheadline.bold()).accessibilityHidden(true)
            TextField(title, text: value, prompt: Text(example))
                .keyboardType(keyboard)
                .textInputAutocapitalization(keyboard == .default ? .sentences : .never)
                .autocorrectionDisabled(keyboard != .default || key == "name")
                .submitLabel(.done).onSubmit { focus = nil }
                .focused($focus, equals: key)
                .font(.body).padding(.horizontal, 13)
                .frame(maxWidth: .infinity, minHeight: 49, alignment: .leading)
                .borderPaper(13)
                .overlay(RoundedRectangle(cornerRadius: 13)
                    .stroke(invalid ? Color.orangeInk : focus == key ? Color.lagoon : Color.clear, lineWidth: 2))
                .accessibilityLabel(Text(title))
                .accessibilityIdentifier("setup-" + key)
        }.id(key)
    }

    private func pair(_ value: Binding<LocalCopy>, en: Bool = false) -> Binding<String> {
        Binding(get: { value.wrappedValue.text(en) }, set: { text in
            let old = value.wrappedValue
            // A copied Spanish fallback or an unchanged preset must follow edits,
            // while an owner's custom English wording is retained for review.
            let automatic = old.en == old.es || SetupPreset.generated(old)
            value.wrappedValue = en ? LocalCopy(es: old.es, en: text) :
                LocalCopy(es: text, en: automatic && old.es != text ? "" : old.en)
        })
    }

    private var englishButton: some View {
        Button {
            focus = nil
            translations.toggle()
        } label: {
            HStack(spacing: 9) {
                Image(systemName: "globe.americas")
                Text(m.t("Inglés opcional", "Optional English")).font(.subheadline.bold())
                Spacer()
                Image(systemName: translations ? "chevron.up" : "chevron.down").font(.footnote.bold())
            }.frame(minHeight: 44).foregroundStyle(Color.lagoon).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(Text(translations ? m.t("Abierto", "Expanded") : m.t("Cerrado", "Collapsed")))
        .accessibilityIdentifier("setup-english")
    }

    private var languageHint: some View {
        Text(m.t("Si dejas el inglés en blanco, se mostrará el texto en español.",
                 "Without a translation, English readers will see the Spanish text."))
            .font(.footnote).foregroundStyle(Color.slate).fixedSize(horizontal: false, vertical: true)
    }

    private var business: some View {
        VStack(alignment: .leading, spacing: 17) {
            field("name", m.t("Nombre del negocio", "Business name"), $profile.name,
                  m.t("Como aparece en el letrero", "As it appears on the sign"))
                .id("identity")
            VStack(alignment: .leading, spacing: 7) {
                Text(m.t("¿Qué ofrecen?", "What do you offer?")).font(.subheadline.bold())
                Picker(m.t("Giro", "Category"), selection: $profile.kind) {
                    ForEach(SetupProfile.kinds, id: \.self) { key in
                        Text(SetupProfile.category(key).text(m.en)).tag(key)
                    }
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("setup-kind")
                .onChange(of: profile.kind) { old, new in
                    if profile.tagline == SetupProfile.category(old) { profile.tagline = LocalCopy(es: "", en: "") }
                    if profile.art == "stand" || profile.art == "wash" || profile.art == "ice" {
                        profile.art = new == "laundry" ? "wash" : new == "treat" ? "ice" : "stand"
                    }
                }
            }.id("category")
            covers
            VStack(alignment: .leading, spacing: 7) {
                field("tagline", m.t("Descripción corta · opcional", "Short description · Spanish, optional"),
                      pair($profile.tagline), SetupProfile.category(profile.kind).es)
                Text(m.t("Si la dejas en blanco, se mostrará el giro.",
                         "Leave it blank to show the category.")).font(.footnote).foregroundStyle(Color.slate)
                englishButton
                if translations {
                    field("tagline-en", m.t("Descripción en inglés", "English description"),
                          pair($profile.tagline, en: true), SetupProfile.category(profile.kind).en)
                    languageHint
                }
            }
        }
    }

    private func coverTitle(_ key: String) -> String {
        switch key {
        case "tacos": return "Tacos"
        case "corn": return m.t("Maíz", "Corn")
        case "ice": return m.t("Paletas", "Ice pops")
        case "wash": return m.t("Lavandería", "Laundry")
        default: return m.t("Puesto", "Stand")
        }
    }

    private var covers: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(m.t("Portada", "Cover") + " · " + coverTitle(profile.art)).font(.subheadline.bold())
            HStack(spacing: 7) {
                ForEach(SetupProfile.covers, id: \.self) { key in
                    let chosen = key == profile.art
                    Button { profile.art = key } label: {
                        Artwork(name: key).frame(height: 64)
                            .clipShape(RoundedRectangle(cornerRadius: 13))
                            .overlay(RoundedRectangle(cornerRadius: 13)
                                .stroke(chosen ? Color.lagoon : Color.edge, lineWidth: chosen ? 3 : 1))
                            .overlay(alignment: .bottomTrailing) {
                                if chosen {
                                    Image(systemName: "checkmark.circle.fill").symbolRenderingMode(.palette)
                                        .foregroundStyle(Color.cream, Color.lagoon).padding(4)
                                }
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(coverTitle(key)))
                    .accessibilityAddTraits(chosen ? [.isSelected] : [])
                    .accessibilityIdentifier("setup-art-" + key)
                }
            }
        }
    }

    private func products(_ proxy: ScrollViewProxy) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if profile.items.count < 60 || profile.items.contains(where: empty) {
                Text(m.t("Agrega con un toque y pon tu precio.", "Tap to add, then enter your price."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 7) {
                        ForEach(SetupPreset.list(profile.kind)) { preset in
                            Button { add(preset, proxy) } label: {
                                Tag(title: preset.short.text(m.en), icon: "plus", accent: true)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(m.t("Agregar ", "Add ") + preset.name.text(m.en))
                            .accessibilityIdentifier("setup-template-" + preset.id)
                        }
                    }
                }
            }
            ForEach(profile.items) { item in
                if let index = profile.items.firstIndex(where: { $0.id == item.id }) {
                    product(item, index, proxy)
                }
            }
            if profile.items.count < 60 {
                Button { add(nil, proxy) } label: {
                    Label(service ? m.t("Agregar servicio", "Add service") : m.t("Agregar artículo", "Add item"),
                          systemImage: "plus.circle.fill")
                        .font(.headline).foregroundStyle(Color.lagoon)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(Color.leaf, in: RoundedRectangle(cornerRadius: 15))
                }
                .buttonStyle(.plain).accessibilityIdentifier("setup-add")
            }
        }.id("products")
    }

    private func product(_ item: Product, _ i: Int, _ proxy: ScrollViewProxy) -> some View {
        let expanded = activeID == item.id
        let title = item.name.es.isEmpty ? m.t("Artículo \(i + 1)", "Item \(i + 1)") : item.name.es
        return VStack(alignment: .leading, spacing: 12) {
            if expanded {
                HStack {
                    Text(m.t("Artículo \(i + 1)", "Item \(i + 1)"))
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                    Spacer()
                    if profile.items.count > 1 {
                        Button {
                            focus = nil
                            if empty(item) { remove(item.id) } else { removing = item.id }
                        } label: {
                            Image(systemName: "trash").foregroundStyle(Color.orangeInk)
                                .frame(width: 44, height: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityLabel(m.t("Quitar ", "Remove ") + title)
                        .accessibilityIdentifier("setup-remove-\(i)")
                    }
                }.frame(minHeight: 25)
                itemFields(item, i)
            } else {
                Button {
                    focus = nil
                    selected = item.id
                    reveal("row-\(item.id)", proxy)
                } label: {
                    HStack(spacing: 10) {
                        Text("\(i + 1)").font(.caption.bold()).frame(width: 28, height: 28)
                            .background(Color.sand, in: Circle())
                        VStack(alignment: .leading, spacing: 3) {
                            Text(title).font(.headline)
                            if !item.detail.es.isEmpty {
                                Text(item.detail.es).font(.footnote).foregroundStyle(Color.slate)
                            }
                        }
                        Spacer()
                        if item.price > 0 {
                            Text(verbatim: "$\(item.price)").font(.headline.monospacedDigit())
                        } else {
                            Text(m.t("Sin precio", "No price")).font(.footnote).foregroundStyle(Color.orangeInk)
                        }
                        Image(systemName: "pencil").foregroundStyle(Color.lagoon)
                    }
                    .multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityIdentifier("setup-edit-\(i)")
            }
        }
        .padding(.horizontal, 13).padding(.vertical, expanded ? 12 : 7).borderPaper(18)
        .id("row-\(item.id)")
    }

    private func itemFields(_ item: Product, _ index: Int) -> some View {
        let name = copyOf(item, detail: false)
        let detail = copyOf(item, detail: true)
        let cost = priceOf(item)
        return VStack(alignment: .leading, spacing: 12) {
            field("item-\(index)", m.t("Nombre en español", "Spanish name"),
                  pair(name), service ? "Lavado" : "Taco al pastor")
            field("price-\(index)", m.t("Precio en pesos · MXN", "Price in pesos · MXN"),
                  cost, m.t("Pesos enteros", "Whole pesos"), keyboard: .numberPad)
            if !cost.wrappedValue.isEmpty && item.price == 0 {
                Text(m.t("Precio de 1 a 999999, sin decimales.", "Use 1 to 999999, no decimals."))
                    .font(.footnote).foregroundStyle(Color.orangeInk)
            }
            field("detail-\(index)", m.t("Porción o unidad", "Portion or unit in Spanish"),
                  pair(detail), service ? "1 kg" : m.t("Ej. 1 pieza, 3 tacos, 500 ml", "e.g. 1 pieza, 3 tacos, 500 ml"))
            if profile.kind == "food" {
                Toggle(isOn: Binding(get: { item.meal }, set: { update(item.id, meal: $0) })) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(m.t("Comida para una persona", "A meal for one")).font(.subheadline.bold())
                        Text(m.t("Aparece en la búsqueda por presupuesto.", "Included in budget searches."))
                            .font(.footnote).foregroundStyle(Color.slate)
                    }
                }
                .frame(minHeight: 44).accessibilityIdentifier("setup-meal-\(index)")
            }
            englishButton
            if translations {
                field("item-\(index)-en", m.t("Nombre en inglés", "English name"),
                      pair(name, en: true), name.wrappedValue.es)
                field("detail-\(index)-en", m.t("Porción en inglés", "English portion or unit"),
                      pair(detail, en: true), detail.wrappedValue.es)
                languageHint
            }
        }
    }

    // Use stable product IDs even if an earlier row is removed while a text field
    // is resigning focus. Keep partially typed currency separate from valid pesos.
    private func update(_ id: String, name: LocalCopy? = nil, detail: LocalCopy? = nil,
                        price: Int? = nil, meal: Bool? = nil) {
        guard let i = profile.items.firstIndex(where: { $0.id == id }) else { return }
        let old = profile.items[i]
        profile.items[i] = Product(id: id, name: name ?? old.name, detail: detail ?? old.detail,
                                   price: price ?? old.price, meal: meal ?? old.meal)
    }

    private func copyOf(_ item: Product, detail: Bool) -> Binding<LocalCopy> {
        Binding(get: {
            let current = profile.items.first(where: { $0.id == item.id }) ?? item
            return detail ? current.detail : current.name
        }, set: { value in
            if detail { update(item.id, detail: value) } else { update(item.id, name: value) }
        })
    }

    private func priceOf(_ item: Product) -> Binding<String> {
        Binding(get: {
            priceText[item.id] ?? (item.price > 0 ? String(item.price) : "")
        }, set: { value in
            priceText[item.id] = value
            update(item.id, price: WholePesos.parse(value, upTo: 999_999) ?? 0)
        })
    }

    private func empty(_ item: Product) -> Bool {
        item.name.es.isEmpty && item.name.en.isEmpty && item.detail.es.isEmpty && item.detail.en.isEmpty &&
            item.price == 0 && !item.meal && (priceText[item.id] ?? "").isEmpty
    }

    private func add(_ preset: SetupPreset?, _ proxy: ScrollViewProxy) {
        focus = nil
        let index: Int
        if let blank = profile.items.firstIndex(where: empty) {
            index = blank
        } else {
            guard profile.items.count < 60 else { return }
            index = profile.items.count
            profile.items.append(SetupProfile.blankItem())
        }
        let id = profile.items[index].id
        selected = id
        if let preset {
            update(id, name: preset.name, detail: preset.detail)
            reveal("price-\(index)", proxy, typing: true)
        } else {
            reveal("item-\(index)", proxy, typing: true)
        }
    }

    private func remove(_ id: String) {
        guard profile.items.count > 1,
              let index = profile.items.firstIndex(where: { $0.id == id }) else { return }
        profile.items.remove(at: index)
        priceText[id] = nil
        selected = profile.items[min(index, profile.items.count - 1)].id
    }


    private var visiting: some View {
        VStack(alignment: .leading, spacing: 15) {
            field("landmark", m.t("Referencia pública", "Public landmark in Spanish"),
                  pair($profile.landmark), m.t("Ej. Junto a la entrada del parque", "e.g. Junto a la entrada del parque"))
            field("hours", m.t("Horario habitual · hora de Playa", "Regular hours · Playa time"),
                  pair($profile.hours), m.t("Días y horas", "Days and times in Spanish"))
            if profile.hours.es.isEmpty && profile.hours.en.isEmpty {
                Menu {
                    ForEach(SetupPreset.schedules, id: \.es) { entry in
                        Button(entry.text(m.en)) { focus = nil; profile.hours = entry }
                    }
                } label: {
                    Label(m.t("Usar un horario en dos idiomas", "Use bilingual hours"),
                          systemImage: "clock.badge.checkmark")
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon).frame(minHeight: 44)
                }.accessibilityIdentifier("setup-hours-presets")
            }
            payments
            VStack(alignment: .leading, spacing: 10) {
                englishButton
                if translations {
                    field("landmark-en", m.t("Referencia en inglés", "Landmark in English"),
                          pair($profile.landmark, en: true), profile.landmark.es)
                    field("hours-en", m.t("Horario en inglés", "Hours in English"),
                          pair($profile.hours, en: true), profile.hours.es)
                    languageHint
                }
            }
            contacts
        }
    }

    private var payments: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(m.t("Formas de pago", "Payment methods")).font(.headline)
            ForEach(SetupProfile.methods, id: \.self) { method in
                let chosen = profile.payments.contains(method)
                Button {
                    focus = nil
                    if chosen { profile.payments.removeAll { $0 == method } }
                    else { profile.payments.append(method) }
                } label: {
                    HStack {
                        Text(SetupProfile.method(method).text(m.en)).font(.body.weight(.medium))
                        Spacer()
                        Image(systemName: chosen ? "checkmark.circle.fill" : "circle")
                            .font(.title3).foregroundStyle(chosen ? Color.lagoon : Color.slate)
                    }
                    .padding(.horizontal, 13).frame(minHeight: 47)
                    .background(chosen ? Color.leaf : Color.cream, in: RoundedRectangle(cornerRadius: 13))
                    .overlay(RoundedRectangle(cornerRadius: 13).stroke(chosen ? Color.lagoon : Color.edge))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(chosen ? [.isSelected] : [])
                .accessibilityIdentifier("setup-payment-" + method)
            }
        }.id("payments")
    }

    private func optional(_ value: Binding<String?>) -> Binding<String> {
        Binding(get: { value.wrappedValue ?? "" }, set: { value.wrappedValue = $0.isEmpty ? nil : $0 })
    }

    @ViewBuilder private var phoneCheck: some View {
        if let phone = profile.normalized.whatsapp,
           phone.range(of: #"^[1-9][0-9]{7,14}$"#, options: .regularExpression) != nil {
            Text(m.t("Número público", "Public number") + " · +" + phone)
                .font(.footnote.weight(.semibold)).foregroundStyle(Color.lagoon)
                .accessibilityIdentifier("setup-phone-preview")
            let input = (profile.whatsapp ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if phone.count == 10 && !input.hasPrefix("+") {
                Button {
                    focus = nil
                    profile.whatsapp = "+52" + phone
                } label: {
                    Text(m.t("Agregar +52 para México", "Add +52 for Mexico"))
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon).frame(minHeight: 44)
                }
                .accessibilityIdentifier("setup-add-mexico-code")
            }
        }
    }

    private var contacts: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                focus = nil
                showContacts.toggle()
            } label: {
                HStack {
                    Image(systemName: "mappin.and.ellipse")
                    Text(m.t("WhatsApp y mapa · opcionales", "WhatsApp & map · optional"))
                        .font(.subheadline.bold()).multilineTextAlignment(.leading)
                    Spacer()
                    Image(systemName: showContacts ? "chevron.up" : "chevron.down").font(.footnote.bold())
                }.frame(minHeight: 44).foregroundStyle(Color.lagoon).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("setup-contacts")
            .accessibilityValue(Text(showContacts ? m.t("Abierto", "Expanded") : m.t("Cerrado", "Collapsed")))
            if showContacts {
                Text(m.t("Estos datos serán públicos. Usa solo el número del negocio y su ubicación de venta.",
                         "These details will be public. Only use the business number and its public location."))
                    .font(.footnote).foregroundStyle(Color.slate)
                field("whatsapp", m.t("WhatsApp con código de país", "WhatsApp with country code"),
                      optional($profile.whatsapp), m.t("+52 y 10 dígitos en México", "+52 and 10 digits in Mexico"),
                      keyboard: .phonePad)
                phoneCheck
                field("maps", m.t("Enlace de Apple Maps o Google Maps", "Apple Maps or Google Maps link"),
                      optional($profile.mapsUrl), "https://…", keyboard: .URL)
                if hasContact {
                    Toggle(isOn: $checkedContacts) {
                        Text(m.t("Confirmé estos datos con el negocio.", "I confirmed these details with the business."))
                            .font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
                    }
                    .onChange(of: checkedContacts) { _, _ in error = nil }
                    .frame(minHeight: 48).id("confirm")
                    .accessibilityIdentifier("setup-confirm-contacts")
                }
            }
        }.padding(.horizontal, 13).padding(.vertical, 8).borderPaper(16)
    }
}

// These are opt-in phrases and units, never prices or claims about a business.
private struct SetupPreset: Identifiable {
    let id: String
    let short, name, detail: LocalCopy

    private init(_ id: String, _ label: String, _ english: String, _ name: String,
                 _ translation: String, _ portion: String, _ unit: String) {
        self.id = id
        short = LocalCopy(es: label, en: english)
        self.name = LocalCopy(es: name, en: translation)
        detail = LocalCopy(es: portion, en: unit)
    }

    static let schedules = [
        LocalCopy(es: "Lun a sáb · 08:00–15:00", en: "Mon–Sat · 8 am–3 pm"),
        LocalCopy(es: "Mar a dom · 18:00–23:00", en: "Tue–Sun · 6–11 pm"),
        LocalCopy(es: "Todos los días · 09:00–18:00", en: "Daily · 9 am–6 pm"),
        LocalCopy(es: "Todos los días · 18:00–23:00", en: "Daily · 6–11 pm")
    ]

    private static let food = [
        SetupPreset("pastor", "Pastor", "Al pastor", "Taco al pastor", "Al pastor taco", "1 taco", "1 taco"),
        SetupPreset("asada", "Asada", "Steak", "Taco de asada", "Grilled steak taco", "1 taco", "1 taco"),
        SetupPreset("pollo", "Pollo", "Chicken", "Taco de pollo", "Chicken taco", "1 taco", "1 taco"),
        SetupPreset("quesadilla", "Quesadilla", "Quesadilla", "Quesadilla", "Quesadilla", "1 pieza", "1 piece"),
        SetupPreset("jamaica", "Jamaica", "Hibiscus", "Agua de jamaica", "Hibiscus drink", "1 vaso", "1 glass")
    ]
    private static let treats = [
        SetupPreset("paleta", "Paleta", "Ice pop", "Paleta", "Ice pop", "1 pieza", "1 piece"),
        SetupPreset("helado", "Helado", "Ice cream", "Helado", "Ice cream", "1 bola", "1 scoop"),
        SetupPreset("marquesita", "Marquesita", "Marquesita", "Marquesita", "Crispy rolled crepe", "1 pieza", "1 piece")
    ]
    private static let laundry = [
        SetupPreset("lavado", "Lavado", "Wash", "Lavado", "Wash", "1 kg", "1 kg"),
        SetupPreset("secado", "Secado", "Dry", "Secado", "Dry", "1 kg", "1 kg"),
        SetupPreset("planchado", "Planchado", "Iron", "Planchado", "Ironing", "1 prenda", "1 garment")
    ]
    static func list(_ kind: String) -> [SetupPreset] {
        switch kind {
        case "laundry": return laundry
        case "treat": return treats
        default: return food
        }
    }

    static func generated(_ copy: LocalCopy) -> Bool {
        schedules.contains(copy) || SetupProfile.kinds.contains(where: { SetupProfile.category($0) == copy }) ||
            (food + treats + laundry).contains(where: { $0.name == copy || $0.detail == copy })
    }
}
