import SwiftUI

struct OwnerDeskPrice: View {
    let item: Product
    let english: Bool
    let practice: Bool
    let submit: (Int) -> Void

    @State private var amount = ""
    @FocusState private var editing: Bool
    private var value: Int? { WholePesos.parse(amount, upTo: 999_999) }
    private var ready: Bool { value != nil && value != item.price }
    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text(t("Cambiar precio", "Change price")).font(.display(30))
                Text(verbatim: item.name.text(english)).font(.title3.bold())
                Text(verbatim: item.detail.text(english)).font(.subheadline).foregroundStyle(Color.slate)
                Text(verbatim: t("Precio actual", "Current price") + " · $\(item.price) MXN")
                    .font(.headline.monospacedDigit())
                Text(t("Nuevo precio por unidad", "New price per unit")).font(.headline)
                HStack {
                    Text("$")
                    TextField(t("Precio", "Price"), text: $amount)
                        .keyboardType(.numberPad).focused($editing)
                        .accessibilityLabel(t("Nuevo precio en pesos", "New price in pesos"))
                        .accessibilityIdentifier("owner-price-value")
                    Text("MXN").font(.subheadline.bold()).foregroundStyle(Color.slate)
                }.font(.title.bold()).padding(15).borderPaper(16)
                if value == nil && !amount.isEmpty {
                    Text(t("Escribe de 1 a 999,999 pesos enteros.", "Enter 1 to 999,999 whole pesos."))
                        .font(.callout.bold()).foregroundStyle(Color.orangeInk)
                } else if let value, ready {
                    Text(verbatim: "$\(item.price) → $\(value) MXN")
                        .font(.title3.monospacedDigit().bold()).foregroundStyle(Color.lagoon)
                        .accessibilityIdentifier("owner-price-preview")
                }
                Text(practice ?
                     t("Solo cambia el precio de la prueba.", "Only the practice price will change.") :
                     t("Se actualizará el precio del menú. El aviso en vivo conserva su duración.",
                       "The menu price will update. Your live update will keep its original end time."))
                    .font(.callout).foregroundStyle(Color.slate)
                    .fixedSize(horizontal: false, vertical: true)
                Button {
                    guard let value, ready else { return }
                    editing = false
                    submit(value)
                } label: {
                    LargeAction(label: t("Guardar precio", "Save price"), symbol: "checkmark")
                }
                .buttonStyle(.plain).disabled(!ready).opacity(ready ? 1 : 0.5)
                .accessibilityIdentifier("owner-price-save")
            }.padding(20).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(t("Listo", "Done")) { editing = false }
                    .accessibilityIdentifier("owner-price-done")
            }
        }
    }
}

struct OwnerDeskHours: View {
    let stand: Stand
    let english: Bool
    let practice: Bool
    let submit: (SpecialHours) -> Void

    @State private var offset = 0
    @State private var mode = "clear"
    @State private var day = ""
    @State private var starts = Date()
    @State private var ends = Date()
    @State private var now = Date()

    private func t(_ es: String, _ en: String) -> String { english ? en : es }
    private var choices: [String] { ["clear", "hours", "closed"] }
    private var rollover: Bool { day != SpecialHours.date(now, offset: offset) }
    private var entry: SpecialHours {
        SpecialHours(day: day, mode: mode, opens: mode == "hours" ? SpecialHours.clock(starts) : nil,
                     closes: mode == "hours" ? SpecialHours.clock(ends) : nil)
    }
    private var original: SpecialHours? { stand.schedule(at: now).first { $0.day == day } }
    private var valid: Bool { !rollover && (mode == "clear" || entry.active(at: now)) }
    private var changed: Bool { mode == "clear" ? original != nil : original != entry }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                Text(t("Horario especial", "Special hours")).font(.display(30))
                Text(t("Solo para la fecha elegida, en hora de Playa. Un aviso en vivo tiene prioridad.",
                       "Applies only to the date selected, in Playa time. A live update takes priority."))
                    .font(.callout).foregroundStyle(Color.slate)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 9) {
                    dayButton(0)
                    dayButton(1)
                }
                VStack(alignment: .leading, spacing: 7) {
                    ForEach(choices, id: \.self) { item in
                        modeButton(item)
                    }
                }
                if mode == "hours" {
                    VStack(spacing: 12) {
                        DatePicker(t("Abre", "Opens"), selection: $starts, displayedComponents: .hourAndMinute)
                            .accessibilityIdentifier("owner-hours-opens")
                        DatePicker(t("Cierra", "Closes"), selection: $ends, displayedComponents: .hourAndMinute)
                            .accessibilityIdentifier("owner-hours-closes")
                    }.padding(16).borderPaper(16)
                }
                preview
                Button {
                    let current = Date()
                    now = current
                    guard day == SpecialHours.date(current, offset: offset),
                          valid, changed else { return }
                    submit(entry)
                } label: {
                    LargeAction(label: practice ? t("Guardar prueba", "Save practice hours") :
                                    t("Guardar horario", "Save hours"), symbol: "calendar")
                }
                .buttonStyle(.plain)
                .disabled(!valid || !changed).opacity(valid && changed ? 1 : 0.5)
                .accessibilityIdentifier("owner-hours-save")
            }.padding(20).contentColumn()
        }
        .environment(\.timeZone, SpecialHours.zone)
        .environment(\.locale, Locale(identifier: english ? "en_US" : "es_MX"))
        .onAppear { if day.isEmpty { load(0) } }
        .task {
            while !Task.isCancelled {
                now = Date()
                do { try await Task.sleep(for: .seconds(10)) } catch { return }
            }
        }
    }

    private func dayButton(_ i: Int) -> some View {
        let date = SpecialHours.calendar.date(byAdding: .day, value: i, to: now) ?? now
        let selected = offset == i && !rollover
        return Button { load(i) } label: {
            VStack(spacing: 4) {
                Text(i == 0 ? t("Hoy", "Today") : t("Mañana", "Tomorrow")).font(.headline)
                Text(Regional.string(date, en: english)).font(.subheadline)
            }
            .padding(.vertical, 13)
            .frame(maxWidth: .infinity)
            .foregroundStyle(selected ? Color.cream : Color.ink)
            .background(selected ? Color.lagoon : Color.cream, in: RoundedRectangle(cornerRadius: 16))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("owner-day-" + String(i))
    }

    private func modeButton(_ choice: String) -> some View {
        let selected = mode == choice
        let title = choice == "clear" ? t("Horario habitual", "Regular hours") :
            (choice == "closed" ? t("Cerrado todo el día", "Closed all day") : t("Otro horario", "Set different hours"))
        return Button { mode = choice } label: {
            HStack(spacing: 10) {
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(Color.lagoon)
                Text(title).font(.headline)
                Spacer()
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .frame(minHeight: 49)
            .background(selected ? Color.leaf : Color.cream, in: RoundedRectangle(cornerRadius: 14))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("owner-hours-" + choice)
    }

    @ViewBuilder private var preview: some View {
        if rollover {
            Text(t("Cambió el día en Playa. Vuelve a elegir la fecha.",
                   "The date changed in Playa. Choose the day again."))
                .font(.callout.bold()).foregroundStyle(Color.orangeInk)
        } else if !valid {
            Text(t("Elige dos horas distintas.", "Choose different opening and closing times."))
                .font(.callout.bold()).foregroundStyle(Color.orangeInk)
        } else {
            VStack(alignment: .leading, spacing: 6) {
                Text(verbatim: mode == "clear" ? stand.hours.text(english) : entry.description(at: now, en: english))
                    .font(.headline).foregroundStyle(Color.lagoon)
                    .accessibilityIdentifier("owner-hours-preview")
                if mode == "hours" && SpecialHours.clock(starts) > SpecialHours.clock(ends) {
                    Text(t("Cierra al día siguiente.", "Closes the following day.")).font(.callout)
                }
                if mode == "clear" && original != nil {
                    Text(t("Se quitará el horario especial de esta fecha.",
                           "The special hours for this date will be removed.")).font(.callout)
                }
            }
        }
    }

    private func load(_ i: Int) {
        let at = Date()
        let key = SpecialHours.date(at, offset: i)
        let old = stand.schedule(at: at).first { $0.day == key }
        func time(_ raw: String) -> Date {
            let parts = raw.split(separator: ":").compactMap { Int($0) }
            guard parts.count == 2 else { return at }
            return SpecialHours.calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: at) ?? at
        }
        now = at
        day = key
        offset = i
        mode = old?.mode ?? "clear"
        starts = time(old?.opens ?? "18:00")
        ends = time(old?.closes ?? "23:00")
    }
}
