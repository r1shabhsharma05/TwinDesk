// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// ReZume (Core/Rezume.swift): its switch, what the computer offers now, and what's taken from it.
import SwiftUI

struct RezumeView: View {
    @EnvironmentObject var core: Core

    var body: some View {
        let _ = core.tick
        let r = core.rezume
        let name = core.host?.name ?? tr("the computer")
        PageScroll(title: "ReZume") {
            VStack(spacing: 12) {
                ToggleRow(symbol: Page.rezume.icon, color: Page.rezume.color, title: "ReZume", detail: tr("Pick up where you left off"), on: opt("on", false))
            }
            .glassCard()
            if r.on {
                if let o = r.incoming {
                    SectionTitle(text: tr("Continue from {name}", ["name": name]))
                    VStack(alignment: .leading, spacing: 10) {
                        Text(o.title).font(.headline).lineLimit(3)
                        Text(o.kind == "web" ? URL(string: o.url)?.host ?? o.url : o.name).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        ButtonRow {
                            Button(tr("Open")) { r.take(o) }.primaryButton()
                            Button(tr("Dismiss")) { r.dismiss() }.secondaryButton()
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .glassCard()
                }
                Text(status(r, name)).font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
                if !r.message.isEmpty { Text(r.message).font(.footnote).frame(maxWidth: .infinity, alignment: .leading) }
                SectionTitle(text: tr("Content"))
                VStack(spacing: 12) {
                    ToggleRow(symbol: "link", title: tr("Web pages"), on: opt("web"))
                    Divider()
                    ToggleRow(symbol: Page.files.icon, title: tr("Documents"), detail: tr("Active document on {name}", ["name": name]), on: opt("docs"))
                }
                .glassCard()
                SectionTitle(text: tr("Items from {name}", ["name": name]))
                VStack(spacing: 12) {
                    ToggleRow(symbol: "display", title: tr("Receive from {name}", ["name": name]), on: opt("receive"))
                    Divider()
                    ToggleRow(symbol: Page.rezume.icon, color: Page.rezume.color, title: tr("Open received items automatically"), on: opt("push"))
                    Divider()
                    ToggleRow(symbol: "bell.fill", title: tr("Show a notification"), detail: tr("Silent, replaced by the next"), on: opt("notify"))
                }
                .glassCard()
            }
        }
    }

    private func status(_ r: Rezume, _ name: String) -> String {
        if !core.connected { return tr("Not connected") }
        if r.peer == nil { return tr("Not available on {name}. Update TwinDesk there.", ["name": name]) }
        return r.peerOn ? tr("Ready") : tr("Off on {name}", ["name": name])
    }

    private func opt(_ k: String, _ def: Bool = true) -> Binding<Bool> {
        Binding(get: { _ = core.tick; return core.rezume.opt(k, def) }, set: { core.rezume.set(k, $0) })
    }
}
