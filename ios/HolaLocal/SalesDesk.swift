import SwiftUI

private enum SalesScreen: Hashable {
    case week
    case start
    case sale(String)
    case expense(String)
    case close(String)
    case voidEntry(String, String)
    case history(String)
}

// The ledger lives in this view only. The parent receives ordinary owner
// snapshots, never the transaction list, tendered amount or change.
struct SalesDesk: View {
    let profile: SetupProfile
    let english: Bool
    let practice: Bool
    let call: ([String: Any]) async throws -> DeskSnapshot
    let update: (DeskSnapshot) -> Void

    @State private var book: SalesBook?
    @State private var screen: SalesScreen?
    @State private var working = false
    @State private var failure: String?
    @State private var success: String?
    @State private var refreshedMenu: SetupProfile?
    @State private var justClosed: String?

    private var t: SalesCopy { SalesCopy(english: english) }
    private var invalid: String {
        t("No pudimos comprobar el registro. Actualiza antes de continuar.",
          "We couldn't verify the records. Refresh before continuing.")
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header
                if let book {
                    overview(book.today)
                    if let shift = book.active, let version = shift.version, shift.closedAt == nil {
                        active(shift, version: version)
                    } else if book.active == nil {
                        if let id = justClosed, let closed = book.recent.first(where: { $0.id == id }) {
                            SalesSummary(shift: closed, english: english)
                            SalesBreakdown(shift: closed, english: english)
                        }
                        newShift
                    } else {
                        Text(invalid).foregroundStyle(Color.orangeInk)
                    }
                    if !book.recent.isEmpty { history(book.recent) }
                }
            }
            .padding(18).contentColumn()
        }
        .refreshable { await read() }
        .task { if book == nil { await read() } }
        .safeAreaInset(edge: .bottom, spacing: 0) { feedback }
        .disabled(working)
        .background(Color.paper.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .tint(.lagoon)
        .privacySensitive()
        .navigationDestination(item: $screen) { page in
            destination(page)
                .disabled(working || failure != nil)
                .safeAreaInset(edge: .bottom, spacing: 0) { feedback }
                .background(Color.paper.ignoresSafeArea())
                .foregroundStyle(Color.ink)
                .tint(.lagoon)
                .privacySensitive()
                .navigationBarTitleDisplayMode(.inline)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Text(t("Ventas y gastos", "Sales & expenses")).font(.display(29))
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                Button { Task { await read() } } label: { Pebble(symbol: "arrow.clockwise") }
                    .accessibilityLabel(t("Actualizar registro", "Refresh records"))
                    .accessibilityIdentifier("sales-refresh")
            }
            Label(practice ? t("Prueba privada · MXN", "Private practice · MXN") :
                        t("Registro privado · MXN", "Private record · MXN"), systemImage: "lock.fill")
                .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
            Text(t("Anota lo que ya cobraste o pagaste. Aquí no se procesan pagos ni se emiten facturas.",
                   "Record money already received or paid. This tool doesn’t process payments or issue invoices."))
                .font(.footnote).foregroundStyle(Color.slate)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func overview(_ day: SalesDay?) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            if let day {
                daily(day)
                Divider()
            }
            Button { open(.week) } label: {
                HStack {
                    Label(t("Últimos 7 días", "Last 7 days"), systemImage: "chart.bar")
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.right").font(.caption.bold())
                }
                .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).disabled(failure != nil)
            .accessibilityIdentifier("sales-week")
        }
        .padding(.horizontal, 12).padding(.top, day == nil ? 0 : 12)
        .background(Color.leaf, in: RoundedRectangle(cornerRadius: 16))
    }

    private func daily(_ day: SalesDay) -> some View {
        DisclosureGroup {
            VStack(alignment: .leading, spacing: 8) {
                Text(t("Incluye todos los turnos desde la medianoche en Playa.",
                       "Across all shifts since midnight in Playa."))
                    .font(.footnote).foregroundStyle(Color.slate)
                ForEach(SalesCopy.methods, id: \.self) { method in
                    if let totals = day.byMethod[method] {
                        Text(verbatim: t.method(method) + " · " + t("Ventas ", "Sales ") +
                             SalesMoney.show(totals.sales) + t(" · Gastos ", " · Expenses ") +
                             SalesMoney.show(totals.expenses))
                            .font(.footnote.monospacedDigit())
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: t("Día en Playa · ", "Playa day · ") + day.day)
                    .font(.footnote.bold()).foregroundStyle(Color.slate)
                Text(verbatim: t("Ventas ", "Sales ") + SalesMoney.show(day.sales) +
                     t(" · Gastos ", " · Expenses ") + SalesMoney.show(day.expenses))
                    .font(.subheadline.monospacedDigit().bold())
            }
        }
        .padding(.bottom, 5)
        .accessibilityIdentifier("sales-day")
    }

    private var newShift: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(t("Sin turno abierto", "No open shift")).font(.display(23))
            Text(t("Al abrir un turno no cambia el aviso que ven tus clientes.",
                   "Opening a shift leaves your public availability unchanged."))
                .font(.subheadline).foregroundStyle(Color.slate)
            Button { open(.start) } label: {
                LargeAction(label: t("Abrir turno", "Open shift"), symbol: "banknote")
            }.buttonStyle(.plain).accessibilityIdentifier("sales-open")
        }.padding(16).borderPaper().disabled(failure != nil)
    }

    private func active(_ shift: SalesShift, version: String) -> some View {
        let entries = shift.entries ?? []
        return VStack(alignment: .leading, spacing: 14) {
            SalesSummary(shift: shift, english: english)
            HStack(alignment: .top, spacing: 10) {
                Button { startSale(shift.id) } label: {
                    LargeAction(label: t("Venta", "Sale"), symbol: "plus", tint: .mango)
                }.accessibilityIdentifier("sales-sale")
                Button { open(.expense(version)) } label: {
                    LargeAction(label: t("Gasto", "Expense"), symbol: "minus")
                }.accessibilityIdentifier("sales-expense")
            }.buttonStyle(.plain)
            DisclosureGroup(t("Por forma de pago", "By payment method")) {
                SalesBreakdown(shift: shift, english: english).padding(.top, 12)
            }.font(.headline).padding(14).borderPaper(16)
            Button { open(.close(version)) } label: {
                Label(t("Cerrar turno", "Close shift"), systemImage: "checkmark.circle")
                    .font(.headline).foregroundStyle(Color.lagoon)
                    .frame(maxWidth: .infinity, minHeight: 46).borderPaper(16)
            }.accessibilityIdentifier("sales-close")
            if !entries.isEmpty {
                SalesEntries(entries: entries, english: english, void: { entry in
                    open(.voidEntry(version, entry.id))
                })
            } else {
                Text(t("Aquí aparecerán las ventas y gastos del turno.",
                       "Sales and expenses for this shift will appear here."))
                    .font(.subheadline).foregroundStyle(Color.slate)
            }
            SalesExportButton(shift: shift, english: english)
        }.disabled(failure != nil)
    }

    private func history(_ shifts: [SalesShift]) -> some View {
        LazyVStack(alignment: .leading, spacing: 8) {
            Text(t("Turnos recientes", "Recent shifts")).font(.display(24))
                .accessibilityAddTraits(.isHeader)
            Text(t("Hasta 30 turnos cerrados · Hora de Playa", "Up to 30 closed shifts · Playa time"))
                .font(.footnote).foregroundStyle(Color.slate)
            ForEach(shifts) { shift in
                Button {
                    Task { await read(id: shift.id) }
                } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(t.date(shift.openedAt)).font(.headline)
                            Text(t("Ventas ", "Sales ") + SalesMoney.show(shift.sales) +
                                 t(" · Gastos ", " · Expenses ") + SalesMoney.show(shift.expenses))
                                .font(.subheadline).foregroundStyle(Color.slate)
                        }
                        .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right").foregroundStyle(Color.lagoon)
                    }.padding(15).borderPaper(16).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityIdentifier("sales-history-" + shift.id)
            }
        }.padding(.top, 8).disabled(failure != nil)
    }

    @ViewBuilder private var feedback: some View {
        if working || failure != nil || success != nil {
            VStack(alignment: .leading, spacing: 8) {
                if working {
                    ProgressView(t("Un momento…", "One moment…")).frame(maxWidth: .infinity, minHeight: 44)
                } else if let failure {
                    Text(verbatim: failure).font(.callout.bold()).foregroundStyle(Color.orangeInk)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("sales-error")
                    Text(t("Actualiza y revisa los movimientos antes de volver a guardar.",
                           "Refresh and check the entries before saving again."))
                        .font(.footnote).fixedSize(horizontal: false, vertical: true)
                    Button { Task { await read() } } label: {
                        Label(t("Actualizar registro", "Refresh records"), systemImage: "arrow.clockwise")
                            .font(.headline).frame(minHeight: 44)
                    }.accessibilityIdentifier("sales-recheck")
                } else if let success {
                    HStack {
                        Text(verbatim: success).font(.callout.bold()).foregroundStyle(Color.lagoon)
                            .accessibilityIdentifier("sales-success")
                        Spacer(minLength: 0)
                        Button { self.success = nil } label: {
                            Image(systemName: "xmark").frame(width: 44, height: 44)
                        }.accessibilityLabel(t("Cerrar aviso", "Dismiss message"))
                            .accessibilityIdentifier("sales-dismiss-message")
                    }
                }
            }
            .padding(.horizontal, 18).padding(.vertical, 8).contentColumn()
            .background(Color.cream.ignoresSafeArea(edges: .bottom))
            .overlay(alignment: .top) { Divider() }
        }
    }

    @ViewBuilder private func destination(_ page: SalesScreen) -> some View {
        switch page {
        case .week:
            SalesWeekReport(english: english, practice: practice, call: call)
        case .start:
            SalesOpening(english: english) { body in write(body, version: nil) }
        case .sale(let version):
            SalesSale(profile: refreshedMenu ?? profile, english: english) { body in write(body, version: version) }
        case .expense(let version):
            SalesExpense(english: english) { body in write(body, version: version) }
        case .close(let version):
            if let shift = book?.active, shift.version == version {
                SalesClosing(shift: shift, english: english) { body in write(body, version: version) }
            } else { Text(invalid).padding(18) }
        case .voidEntry(let version, let id):
            if let entry = book?.active?.entries?.first(where: { $0.id == id && $0.voidedAt == nil }) {
                SalesVoid(entry: entry, english: english) {
                    write(["op": "void", "entry": id], version: version)
                }
            } else { Text(invalid).padding(18) }
        case .history(let id):
            if let detail = book?.detail, detail.id == id, detail.closedAt != nil {
                SalesHistory(shift: detail, english: english)
            } else { Text(invalid).padding(18) }
        }
    }

    // Load current prices before quoting a sale. A closed or replaced shift
    // must never receive a transaction intended for the previous drawer.
    private func startSale(_ shiftID: String) {
        guard !working, failure == nil, screen == nil else { return }
        Task { @MainActor in
            await read()
            guard failure == nil, !working, screen == nil, let latest = book?.active,
                  latest.id == shiftID, let version = latest.version, latest.closedAt == nil else { return }
            open(.sale(version))
        }
    }

    private func open(_ destination: SalesScreen) {
        guard !working, failure == nil else { return }
        success = nil
        screen = destination
    }

    @MainActor private func read(id: String? = nil) async {
        guard !working else { return }
        working = true
        success = nil
        defer { working = false }
        do {
            // A laptop or another phone may have edited the menu. Refresh it
            // along with the register, without replacing an open sale form.
            if id == nil {
                let fresh = try await call(["action": "me"])
                guard fresh.role == "owner", fresh.practice == practice,
                      let menu = fresh.profile, menu.id == profile.id else { failure = invalid; return }
                refreshedMenu = menu
                update(fresh)
            }
            var payload: [String: Any] = ["action": "book", "op": "read"]
            if let id { payload["id"] = id }
            let response = try await call(payload)
            guard let latest = response.book else { failure = invalid; return }
            if let id, latest.detail?.id != id { failure = invalid; return }
            book = latest
            failure = nil
            justClosed = nil
            screen = id.map { SalesScreen.history($0) }
        } catch {
            failure = error.localizedDescription
        }
    }

    private func write(_ input: [String: Any], version: String?) {
        guard !working, failure == nil, let op = input["op"] as? String else { return }
        let oldID = book?.active?.id
        if op == "open" {
            guard book != nil && book?.active == nil else { failure = invalid; return }
        } else {
            guard let version, !version.isEmpty, book?.active?.version == version,
                  book?.active?.closedAt == nil else { failure = invalid; return }
        }
        var payload = input
        payload["action"] = "book"
        payload["requestId"] = UUID().uuidString.lowercased()
        if let version { payload["version"] = version }
        working = true
        success = nil
        Task { @MainActor in
            defer { working = false }
            do {
                let response = try await call(payload)
                guard let latest = response.book else {
                    failure = invalid
                    return
                }
                book = latest
                justClosed = op == "close" ? oldID : nil
                screen = nil
                switch op {
                case "open": success = t("Turno abierto.", "Shift opened.")
                case "sale": success = t("Venta registrada.", "Sale recorded.")
                case "expense": success = t("Gasto registrado.", "Expense recorded.")
                case "void": success = t("Movimiento anulado.", "Entry voided.")
                case "close": success = t("Turno cerrado.", "Shift closed.")
                default: break
                }
            } catch {
                // Never resubmit an uncertain payment record automatically.
                failure = error.localizedDescription
            }
        }
    }
}
