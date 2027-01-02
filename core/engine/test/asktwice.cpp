// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// Two asks for the same address at once, outside the Mac path: both hear the answer, not only the second.
#include "../discovery.h"
#include "../net.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>

using namespace td;

int main() {
  constexpr int kPort = 49731;
  const int peer = net::socket(AF_INET, SOCK_DGRAM);
  net::set(peer, SOL_SOCKET, SO_REUSEADDR);
  sockaddr_in at{};
  at.sin_family = AF_INET, at.sin_port = htons(kPort);
  inet_pton(AF_INET, "127.0.1.5", &at.sin_addr);
  if (peer < 0 || ::bind(peer, reinterpret_cast<sockaddr *>(&at), sizeof at) != 0) return fprintf(stderr, "asktwice: no peer socket\n"), 1;

  Loop loop;
  Discovery::Options o;
  o.id = "me", o.name = "Me", o.fp = "ab", o.ports.udp = o.ports.standard = kPort;
  o.ifaces = [] { return std::vector<Iface>{{"Ethernet", "127.0.1.1", "255.255.255.0", "127.0.1.255"}}; };
  Discovery d(loop, o);
  int answered = 0;
  const auto done = [&](const Json &x) { if (x["id"].is("p")) answered++; };
  d.start();
  loop.after(100, [&] { d.ask("127.0.1.5", done), d.ask("127.0.1.5", done); });
  loop.after(300, [&] { // the peer answers the probes
    const char *beacon = R"({"t":"beacon","v":1,"id":"p","name":"Dev p","os":"win","port":47800,"fp":"AA:BB","role":"host"})";
    sockaddr_in to{};
    to.sin_family = AF_INET, to.sin_port = htons(kPort);
    inet_pton(AF_INET, "127.0.0.1", &to.sin_addr);
    net::sendto(peer, beacon, strlen(beacon), reinterpret_cast<sockaddr *>(&to), sizeof to);
  });
  loop.after(1200, [&] { loop.stop(); });
  loop.run();
  if (answered != 2) return fprintf(stderr, "asktwice: %d of 2 asks answered\n", answered), 1;
  puts("asktwice: ok");
}
