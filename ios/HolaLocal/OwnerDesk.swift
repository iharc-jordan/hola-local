import SwiftUI

// Keep an operation tied to the version the owner actually reviewed. In
// particular a refresh cannot silently rebase an old price or reopening.
private struct OwnerDeskRoute: Hashable {
    enum Screen: Hashable {
        case price(Product)
        case hours(Stand)
        case profile(SetupProfile, editing: Bool)
        case preview(SetupProfile)
        case share(Stand)
        case trial(Stand)
        case book
        case channels
        case withdraw
    }
    let screen: Screen
    let version: String

    var readsLatest: Bool {
        switch screen {
        case .book, .channels, .share: return true
        default: return false
        }
    }
}

struct OwnerDesk: View {
    let snapshot: DeskSnapshot
    let english: Bool
    let call: ([String: Any]) async throws -> DeskSnapshot
    let update: (DeskSnapshot) -> Void
    let account: () -> Void

    @EnvironmentObject private var market: MarketStore
    @Environment(\.scenePhase) private var phase
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var route: OwnerDeskRoute?
    @State private var pending: OwnerDeskShift?
    @State private var working = false
    @State private var failure: String?
    @State private var success: String?
    @State private var now = Date()

    init(snapshot: DeskSnapshot, english: Bool,
         call: @escaping ([String: Any]) async throws -> DeskSnapshot,
         update: @escaping (DeskSnapshot) -> Void, account: @escaping () -> Void) {
        self.snapshot = snapshot
        self.english = english
        self.call = call
        self.update = update
        self.account = account
    }

    private func t(_ es: String, _ en: String) -> String { english ? en : es }
    private var version: String { snapshot.version ?? "" }
    private var deadline: Date? {
        snapshot.expiresAt ?? snapshot.verifiedAt?.addingTimeInterval(30 * 86400)
    }
    private var active: Stand? {
        guard snapshot.state == "active", let stand = snapshot.stand, !version.isEmpty,
              stand.id == snapshot.profile?.id, stand.valid(at: now), deadline.map({ $0 > now }) ?? false
        else { return nil }
        return stand
    }
    private var renewSoon: Bool { deadline.map { $0.timeIntervalSince(now) < 3 * 86400 } ?? false }
    private var canSavePrivately: Bool {
        snapshot.state == "expired" || snapshot.state == "withdrawn" ||
            (snapshot.state == "active" && deadline.map { $0 <= Date() } == true)
    }
    private var pendingHere: OwnerDeskShift? { pending?.version == version ? pending : nil }
    private var changedMessage: String {
        t("La ficha cambió. Actualízala y revisa los datos antes de continuar.",
          "The listing changed. Refresh it and check the details before continuing.")
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header
                if let profile = snapshot.profile, !version.isEmpty {
                    if let stand = active {
                        if renewSoon { renewal(profile, inactive: false) }
                        businessTools
                        shiftPanel(stand)
                        customerLinks(profile, stand: stand)
                        hoursPanel(stand)
                        inventory(stand, profile: profile)
                        if !renewSoon { renewal(profile, inactive: false) }
                        Button(role: .destructive) { open(.withdraw) } label: {
                            Label(t("Retirar ficha", "Unlist business"), systemImage: "eye.slash")
                                .font(.subheadline.bold()).frame(minHeight: 48).foregroundStyle(Color.orangeInk)
                        }.accessibilityIdentifier("owner-withdraw")
                    } else {
                        renewal(profile, inactive: true)
                        businessTools
                        customerLinks(profile, stand: nil)
                    }
                } else {
                    Text(t("No pudimos comprobar tu ficha. Actualiza para volver a intentarlo.",
                           "We couldn't check your listing. Refresh to try again."))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, 18).padding(.vertical, 14).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
        .refreshable { await refresh() }
        .safeAreaInset(edge: .bottom, spacing: 0) { footer(onDesk: true) }
        .disabled(working)
        .foregroundStyle(Color.ink)
        .background(Color.paper.ignoresSafeArea())
        .tint(.lagoon)
        .navigationDestination(item: $route) { destination in
            detail(destination)
                .safeAreaInset(edge: .bottom, spacing: 0) { footer(onDesk: false) }
                .disabled(working)
                .foregroundStyle(Color.ink)
                .background(Color.paper.ignoresSafeArea())
                .tint(.lagoon)
                .navigationBarTitleDisplayMode(.inline)
        }
        .onChange(of: phase) { _, next in
            // An open QR checks its own listing. Never rebase a form in progress.
            if next == .active, route == nil, !snapshot.practice, snapshot.state == "active" {
                Task { await refresh() }
            }
        }
        .task {
            while !Task.isCancelled {
                now = Date()
                do { try await Task.sleep(for: .seconds(12)) } catch { return }
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            if snapshot.practice {
                Label(t("Prueba privada · Sin ficha pública", "Private practice · No public listing"),
                      systemImage: "lock.fill")
                    .font(.footnote.bold()).padding(11)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.sand, in: RoundedRectangle(cornerRadius: 13))
                    .accessibilityIdentifier("owner-practice")
            }
            HStack(alignment: .center, spacing: 7) {
                Label("Playa · " + clock(now), systemImage: "clock")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Color.slate)
                Spacer(minLength: 0)
                Button { Task { await refresh() } } label: { Pebble(symbol: "arrow.clockwise") }
                    .accessibilityLabel(t("Actualizar ficha", "Refresh listing"))
                    .accessibilityIdentifier("owner-refresh")
                Button(action: account) { Pebble(symbol: "person.crop.circle", shade: .leaf, ink: .lagoon) }
                    .accessibilityLabel(t("Cuenta y acceso", "Account and access"))
                    .accessibilityIdentifier("owner-account")
            }.buttonStyle(.plain)
            Text(verbatim: snapshot.profile?.name ?? t("Mi negocio", "My business"))
                .font(.display(32)).fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader).accessibilityIdentifier("owner-name")
        }
    }

    private func clock(_ date: Date) -> String { Regional.string(date, en: english, clock: true) }

    private func shiftPanel(_ stand: Stand) -> some View {
        let shift = pendingHere ?? OwnerDeskShift(stand: stand, version: version, now: now)
        return OwnerDeskStatus(stand: stand, shift: shift, now: now, expires: deadline,
                               english: english, dirty: pendingHere != nil, practice: snapshot.practice,
                               change: changeShift, reset: resetShift, publish: publish)
    }

    private func inventory(_ stand: Stand, profile: SetupProfile) -> some View {
        let shift = pendingHere ?? OwnerDeskShift(stand: stand, version: version, now: now)
        return OwnerDeskStock(stand: stand, shift: shift, english: english, change: changeShift,
                              price: { item in open(.price(item)) },
                              edit: { open(.profile(profile, editing: true)) })
    }

    private var businessTools: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
        return layout {
            Button { open(.book) } label: {
                toolLabel("book.closed.fill", t("Ventas y gastos", "Sales & expenses"), .mango)
            }
            .accessibilityHint(t("Registro privado en pesos", "Private records in pesos"))
            .accessibilityIdentifier("owner-book")
            Button { open(.channels) } label: {
                toolLabel("link", t("Pedidos", "Order links"), .leaf)
            }
            .accessibilityHint(t("Enlaces y mensajes de ejemplo", "Ordering links and sample messages"))
            .accessibilityIdentifier("owner-channels")
        }.buttonStyle(.plain)
    }

    private func toolLabel(_ symbol: String, _ title: String, _ color: Color) -> some View {
        Label(title, systemImage: symbol)
            .font(.subheadline.bold()).multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 8).padding(.vertical, 6)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(color, in: RoundedRectangle(cornerRadius: 16))
            .contentShape(Rectangle())
    }

    private func customerLinks(_ profile: SetupProfile, stand: Stand?) -> some View {
        HStack(spacing: 12) {
            Button { open(.preview(profile)) } label: {
                Label(t("Ver ficha", "Preview"), systemImage: "eye")
                    .font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 48)
                    .foregroundStyle(Color.lagoon).borderPaper(16)
            }.accessibilityIdentifier("owner-view")
            if let stand, !snapshot.practice {
                Button { open(.share(stand)) } label: {
                    Label(t("Compartir QR", "Share QR"), systemImage: "qrcode")
                        .font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 48)
                        .background(Color.mango, in: RoundedRectangle(cornerRadius: 16))
                }.accessibilityIdentifier("owner-qr")
            } else if let stand, snapshot.practice {
                Button { open(.trial(stand)) } label: {
                    Label(t("QR de prueba", "Test QR"), systemImage: "lock.fill")
                        .font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 48)
                        .background(Color.sand, in: RoundedRectangle(cornerRadius: 16))
                }.accessibilityIdentifier("owner-trial")
            }
        }.buttonStyle(.plain)
    }

    private func hoursPanel(_ stand: Stand) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(t("Horario", "Hours")).font(.display(24))
                Spacer()
                Button { open(.hours(stand)) } label: {
                    Label(t("Cambiar", "Change"), systemImage: "calendar")
                        .font(.subheadline.bold()).frame(minHeight: 44)
                }.accessibilityLabel(t("Cambiar horario especial", "Change special hours"))
                    .accessibilityIdentifier("owner-hours")
            }
            Text(verbatim: stand.hours.text(english)).font(.callout)
            ForEach(stand.schedule(at: now)) { day in
                Label(day.description(at: now, en: english), systemImage: "calendar")
                    .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                    .accessibilityIdentifier("owner-special-" + day.day)
            }
            Text(t("Puedes cambiar solo hoy o mañana. Un aviso en vivo tiene prioridad.",
                   "Change just today or tomorrow. A live update takes priority."))
                .font(.footnote).foregroundStyle(Color.slate)
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    private func renewal(_ profile: SetupProfile, inactive: Bool) -> some View {
        let withdrawn = snapshot.state == "withdrawn"
        let urgent = inactive || renewSoon
        let title = inactive ? (withdrawn ? t("Ficha retirada", "Listing removed") :
            t("Ficha vencida", "Listing expired")) :
            (urgent ? t("Renueva pronto", "Time to renew") : t("Tu ficha", "Your listing"))
        return VStack(alignment: .leading, spacing: 11) {
            Text(title).font(.display(23)).accessibilityIdentifier("owner-review-status")
            if inactive {
                Text(t("Tu ficha está oculta. Puedes guardar cambios en privado o reactivarla por 30 días.",
                       "Your listing is hidden. Save edits privately or restore it for 30 days."))
                    .font(.callout)
            } else if let date = deadline {
                Text(t("Revisa antes del ", "Review by ") + Regional.string(date, en: english)
                     + " · " + clock(date) + t(" en Playa", " in Playa"))
                    .font(.subheadline.weight(.semibold))
            }
            Button { open(.profile(profile, editing: false)) } label: {
                Label(inactive ? t("Revisar y reactivar", "Review and restore") :
                        t("Revisar y renovar", "Review and renew"), systemImage: "arrow.clockwise")
                    .font(.headline).frame(minHeight: 44)
            }.accessibilityIdentifier("owner-renew")
            if inactive {
                Button { open(.profile(profile, editing: true)) } label: {
                    Label(t("Editar ficha", "Edit listing"), systemImage: "pencil")
                        .font(.headline).frame(minHeight: 44)
                }.accessibilityIdentifier("owner-edit")
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(urgent ? Color.sand : Color.cream, in: RoundedRectangle(cornerRadius: 20))
    }

    @ViewBuilder private func footer(onDesk: Bool) -> some View {
        if working || failure != nil || (onDesk && (success != nil || pendingHere != nil)) {
            VStack(alignment: .leading, spacing: 8) {
                if working {
                    ProgressView(t("Un momento…", "One moment…")).frame(maxWidth: .infinity, minHeight: 44)
                } else {
                    if let message = failure ?? (onDesk ? success : nil) {
                        HStack(spacing: 12) {
                            Text(verbatim: message).font(.subheadline.weight(.semibold))
                                .fixedSize(horizontal: false, vertical: true)
                                .foregroundStyle(failure == nil ? Color.lagoon : Color.orangeInk)
                                .accessibilityIdentifier(failure == nil ? "owner-success" : "owner-error")
                            Spacer(minLength: 0)
                            Button { failure = nil; success = nil } label: {
                                Image(systemName: "xmark").frame(width: 44, height: 44)
                            }.accessibilityLabel(t("Cerrar aviso", "Dismiss message"))
                                .accessibilityIdentifier("owner-dismiss-message")
                        }
                    }
                    if onDesk, let pending = pendingHere, let stand = active {
                        HStack(spacing: 10) {
                            Button(action: resetShift) {
                                Image(systemName: "arrow.uturn.backward").font(.headline)
                                    .frame(width: 44, height: 44)
                            }.accessibilityLabel(t("Deshacer cambios", "Reset changes"))
                                .accessibilityIdentifier("owner-reset")
                            Button { publish(pending) } label: {
                                LargeAction(label: pending.summary(stand, english: english), symbol: "checkmark")
                            }.accessibilityIdentifier("owner-stock-publish")
                                .disabled(pending.status == nil)
                        }
                    }
                }
            }
            .padding(.horizontal, 18).padding(.vertical, 8).contentColumn()
            .background(Color.cream.ignoresSafeArea(edges: .bottom))
            .overlay(alignment: .top) { Divider() }
        }
    }

    @ViewBuilder private func detail(_ destination: OwnerDeskRoute) -> some View {
        if destination.version != version && !destination.readsLatest {
            Text(changedMessage).padding(20).accessibilityIdentifier("owner-stale")
        } else {
            switch destination.screen {
            case .book:
                if let profile = snapshot.profile {
                    SalesDesk(profile: profile, english: english, practice: snapshot.practice,
                              call: call, update: update)
                        .id(profile.id)
                }
            case .channels:
                OwnerChannels(snapshot: snapshot, english: english, call: call, update: update)
            case .price(let item):
                OwnerDeskPrice(item: item, english: english, practice: snapshot.practice) { price in
                    send(["action": "price", "item": item.id, "price": price, "expected": item.price],
                         version: destination.version, message: t("Precio guardado.", "Price saved."))
                }
            case .hours(let stand):
                OwnerDeskHours(stand: stand, english: english, practice: snapshot.practice) { hours in
                    var payload: [String: Any] = ["action": "hours", "day": hours.day, "mode": hours.mode]
                    if let from = hours.opens, let to = hours.closes {
                        payload["opens"] = from
                        payload["closes"] = to
                    } else {
                        payload["opens"] = NSNull()
                        payload["closes"] = NSNull()
                    }
                    send(payload, version: destination.version, message: t("Horario guardado.", "Hours saved."))
                }
            case .profile(let profile, let editing):
                OwnerDeskReview(profile: profile, editing: editing, english: english,
                                practice: snapshot.practice, active: active != nil,
                                allowPrivate: canSavePrivately, savePrivate: { reviewed in
                    save(reviewed, version: destination.version, privately: true)
                }) { reviewed in
                    save(reviewed, version: destination.version)
                }
            case .preview(let profile):
                OwnerDeskPreview(profile: profile, english: english, stand: active)
            case .share(let stand):
                if !snapshot.practice, stand.id == snapshot.profile?.id {
                    OwnerDeskPublicQR(standID: stand.id, login: snapshot.login, english: english,
                                      config: market.config, call: call, update: update)
                }
            case .trial(let stand):
                if snapshot.role == "owner", snapshot.practice, snapshot.state == "active",
                   snapshot.stand?.id == stand.id, stand.id == snapshot.profile?.id,
                   let end = deadline {
                    OwnerDeskTrial(stand: stand, version: destination.version, deadline: end,
                                   english: english, call: call)
                } else {
                    Text(changedMessage).padding(20).accessibilityIdentifier("owner-stale")
                }
            case .withdraw:
                withdrawal(destination.version)
            }
        }
    }

    private func withdrawal(_ reviewedVersion: String) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Image(systemName: "eye.slash").font(.largeTitle).foregroundStyle(Color.orangeInk)
                Text(t("¿Retirar la ficha?", "Unlist this business?")).font(.display(30))
                Text(verbatim: snapshot.profile?.name ?? "").font(.headline)
                Text(snapshot.practice ?
                     t("Se ocultará esta ficha de prueba. Tu cuenta seguirá activa.",
                       "This practice listing will be hidden. Your account stays active.") :
                     t("Dejará de aparecer en la guía y el enlace del código QR dejará de mostrar la ficha. Tu cuenta seguirá activa.",
                       "This removes the listing from the guide and its QR link. Your account stays active."))
                Text(t("Podrás revisar la ficha y reactivarla después.",
                       "You can review and restore the listing later."))
                    .font(.callout).foregroundStyle(Color.slate)
                Button(role: .destructive) {
                    send(["action": "withdraw", "confirm": true], version: reviewedVersion,
                         message: t("Ficha retirada.", "Listing removed."))
                } label: {
                    LargeAction(label: t("Retirar ficha", "Unlist business"), symbol: "eye.slash", tint: .orangeInk)
                }.accessibilityIdentifier("owner-confirm-withdraw")
                Button(t("Cancelar", "Cancel")) { route = nil }
                    .font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                    .accessibilityIdentifier("owner-cancel-withdraw")
            }.padding(20).contentColumn()
        }
    }

    private func open(_ screen: OwnerDeskRoute.Screen) {
        guard !working, !version.isEmpty else { return }
        success = nil
        failure = nil
        route = OwnerDeskRoute(screen: screen, version: version)
    }

    private func changeShift(_ draft: OwnerDeskShift) {
        guard !working else { return }
        failure = nil
        success = nil
        pending = draft
    }

    private func resetShift() {
        pending = nil
        failure = nil
        success = nil
    }

    private func publish(_ shift: OwnerDeskShift) {
        guard let stand = active, let body = shift.request(for: stand) else { return }
        let message = snapshot.practice ? t("Prueba guardada.", "Practice update saved.") :
            t("Aviso publicado.", "Update published.")
        send(body, version: shift.version, message: message)
    }

    private func save(_ profile: SetupProfile, version: String, privately: Bool = false) {
        guard profile.ready, profile.id == snapshot.profile?.id,
              let data = try? JSONEncoder().encode(profile),
              let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            failure = t("Revisa los datos de la ficha.", "Check the listing details.")
            return
        }
        if privately {
            guard canSavePrivately else { failure = changedMessage; return }
            send(["action": "savePrivate", "profile": dict], version: version,
                 message: t("Cambios guardados. La ficha sigue oculta.", "Saved privately. Your listing stays hidden."))
        } else {
            send(["action": "save", "terms": "in-person-v1", "approve": true, "profile": dict],
                 version: version, message: t("Ficha actualizada por 30 días.", "Listing updated for 30 days."))
        }
    }

    private func send(_ payload: [String: Any], version expected: String, message: String) {
        guard !working else { return }
        guard !expected.isEmpty, expected == version else { failure = changedMessage; return }
        working = true
        success = nil
        failure = nil
        var body = payload
        body["version"] = expected
        Task { @MainActor in
            defer { working = false }
            do {
                let fresh = try await call(body)
                let action = payload["action"] as? String
                if action == "savePrivate" {
                    guard fresh.state == "withdrawn", fresh.stand == nil, fresh.profile?.id == snapshot.profile?.id,
                          let next = fresh.version, !next.isEmpty else {
                        failure = changedMessage
                        return
                    }
                }
                // Price and hours leave the current menu IDs and stock intact.
                // Carry an unsent shift across these two known writes only.
                if (action == "price" || action == "hours"), var shift = pendingHere,
                   let next = fresh.version, let stand = fresh.stand, stand.id == snapshot.stand?.id {
                    shift.version = next
                    pending = shift
                } else { pending = nil }
                now = Date()
                route = nil
                success = message
                update(fresh)
            } catch {
                failure = error.localizedDescription
            }
        }
    }

    @MainActor private func refresh() async {
        guard !working else { return }
        working = true
        success = nil
        failure = nil
        defer { working = false }
        do {
            let fresh = try await call(["action": "me"])
            if let draft = pending, draft.version != fresh.version {
                pending = nil
                failure = t("La ficha cambió. Revisa el nuevo estado antes de publicar.",
                            "The listing changed. Check the new status before publishing.")
            }
            now = Date()
            update(fresh)
        } catch {
            failure = error.localizedDescription
        }
    }
}
