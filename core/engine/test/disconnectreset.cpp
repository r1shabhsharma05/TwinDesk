// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// Disconnect alerts turned off and on again while a phone stays connected: when it then drops, the alert still comes.
// reset() takes away what's waiting or shown; it must not forget who's connected.
#include "../alerts.h"
#include "hand.h"
#include <cstdio>

using namespace td;

int main() {
  Hand clock;
  bool on = true;
  int told = 0, untold = 0;
  DisconnectWatch w(clock, {[&] { return on; }, [&](const std::string &, const std::string &) { return ++told; }, [&](int) { untold++; }});
  int session = 0;
  const DisconnectWatch::Session phone{"phone", "Pixel", &session, true, false};
  w.begin(phone);
  on = false, w.reset(); // the setting turned off: nothing waiting or shown to take away
  on = true;             // and on again, the phone still connected
  w.end(phone);
  clock.pass(DisconnectWatch::kDelayMs);
  if (told != 1 || untold) return fprintf(stderr, "disconnectreset: told %d, untold %d\n", told, untold), 1;
  puts("disconnectreset: ok");
}
