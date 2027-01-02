// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// droproom.cpp for test/droproom.js: one room; a line of JSON in is something that happens to it, a line out is what it did.
#include "../droproom.h"
#include <iostream>

using namespace td;
struct Made : Clock { // as the script says
  int64_t at = 1000;
  int ids = 0;
  std::map<int, std::pair<int64_t, std::function<void()>>> timers;
  int64_t now() override { return at; }
  int after(int ms, std::function<void()> fn) override { return timers[++ids] = {at + ms, std::move(fn)}, ids; }
  void cancel(int id) override { timers.erase(id); }
  void to(int64_t when) {
    at = when;
    for (bool any = true; any;) {
      any = false;
      for (const auto &[id, t] : timers) if (t.first <= at) {
        const auto fn = t.second;
        timers.erase(id), fn(), any = true;
        break;
      }
    }
  }
};

int main() {
  Made clock;
  Json out = Json::List{}, near = Json::List{}, phones = Json::List{}, members = Json::List{}, settings;
  std::string next;
  std::unique_ptr<DropRoom> room;
  const auto in = [](const Json &l, const std::string &id) { return std::any_of(l.list().begin(), l.list().end(), [&](const Json &x) { return x.is(id); }); };
  for (std::string line; std::getline(std::cin, line);) {
    Json m;
    if (!Json::parse(line, m)) return 1;
    out = Json::List{};
    if (m.has("near")) near = m["near"];
    if (m.has("members")) members = m["members"];
    if (m.has("id")) next = m["id"].s();
    clock.to(int64_t(m["at"].num()));
    if (m["do"].is("make")) {
      room.reset();
      if (!settings) settings = m["settings"];
      phones = m["phones"];
      DropRoom::Hooks h;
      h.self = m["self"].s(), h.os = m["os"].s(), h.dir = m["dir"].s();
      h.name = [n = m["name"].s()] { return n; }, h.id = [&] { return next; };
      h.settings = [&] { return settings; }, h.set = [&](const Json &s) { settings = s; };
      h.links = [&] { std::vector<std::string> l; for (const Json &x : near.list()) l.push_back(x.s()); return l; };
      h.send = [&](const std::string &id, const Json &x) { return out.push(Json{{"to", id}, {"m", x}}), true; };
      h.phone = [&](const std::string &id) { return in(phones, id); }, h.members = [&] { return members; };
      h.change = [] {}, h.note = [&](const std::string &t, const std::string &b) { out.push(Json{{"note", t}, {"body", b}}); };
      h.pick = [](DropRoom::Answer done) { done(Json::List{}); };
      h.open = [&](const std::string &p) { out.push(Json{{"open", p}}); }, h.reveal = [&](const std::string &p) { out.push(Json{{"reveal", p}}); };
      h.downloads = [d = m["dir"].s() + "/Downloads"] { return d; }, h.log = [](const std::string &x) { std::cerr << x << "\n"; };
      if (m.has("keep")) h.keep = size_t(m["keep"].num());
      room = std::make_unique<DropRoom>(clock, std::move(h));
    } else if (m["do"].is("up")) room->up(m["who"].s());
    else if (m["do"].is("heard")) room->heard(m["m"], m["from"].s());
    else if (m["do"].is("act")) room->act(m["a"], [&](const Json &r) { out.push(Json{{"answer", r}}); });
    std::cout << Json{{"out", out}, {"state", room->state()}}.text() << std::endl;
  }
}
