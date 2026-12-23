#!/bin/sh
# Keep the Mac awake, unlocked and online for an unattended screen recording of the egypt.islam.museum build.
#
#   sh scripts/making-of/unattended.sh check     read-only: report every setting that could stop the recording
#   sh scripts/making-of/unattended.sh start     hold the Mac awake, stop the screen saver, start the network watchdog
#   sh scripts/making-of/unattended.sh stop      release everything and restore the screen saver setting
#
# What it does WITHOUT an administrator password (user level, undone by "stop"):
#   - caffeinate -dimsu: no display sleep, no idle sleep, no disk sleep, no system sleep on mains power, and it
#     declares the user active, so the screen saver and the lock screen never start;
#   - sets the screen saver's idle time to 0 (never) for this user, saving the old value to restore;
#   - a network watchdog: pings every 30 s; after 3 failures it logs, notifies, and turns Wi-Fi off and on once.
# What needs the founder's administrator password (printed by "check", never run by an agent):
#   sudo pmset -c sleep 0 displaysleep 0 disksleep 0 powernap 0 standby 0
#   sudo softwareupdate --schedule off
# and afterwards, to restore the values read on 23 December 2026:
#   sudo pmset -c sleep 1 displaysleep 10 disksleep 10 powernap 1 standby 1
#   sudo softwareupdate --schedule on
set -u
ROOT="${EGYPT_RAW:-/Volumes/LaCie/egypt-museum-raw}"
STATE="$ROOT/making-of/records"
mkdir -p "$STATE"
LOG="$STATE/run-log.md"
note() { printf '%s  %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG"; }

check() {
  echo "== Power on mains (pmset -g custom, AC Power)"
  pmset -g custom | awk '/AC Power/{f=1;next} /Power:/{f=0} f' | grep -E " (sleep|displaysleep|disksleep|powernap|standby) "
  echo "   wanted: sleep 0, displaysleep 0, disksleep 0, powernap 0, standby 0 (or caffeinate held, see start)"
  echo "== On mains power?"; pmset -g batt | head -2
  echo "== Screen saver idle time (0 = never):"; defaults -currentHost read com.apple.screensaver idleTime 2>/dev/null || echo "   not set (system default applies)"
  echo "== Lock after screen saver or display sleep:"; sysadminctl -screenLock status 2>&1 | tail -1
  echo "   with caffeinate -dimsu held, neither the screen saver nor display sleep happens, so the lock never triggers"
  echo "== Automatic updates:"; softwareupdate --schedule 2>&1 | tail -1
  echo "== Network:"; route -n get default 2>/dev/null | grep interface; ping -c 2 -t 5 1.1.1.1 >/dev/null 2>&1 && echo "   online" || echo "   OFFLINE"
  echo "== Free space on the LaCie:"; df -h "$ROOT" | tail -1
  echo "== Other things to set by hand: Focus (Do Not Disturb) on; Claude app permission mode chosen so the run does not"
  echo "   stop for approvals; lid open; Ethernet preferred over Wi-Fi if a cable is available; cooling pad on."
}

start() {
  if [ -f "$STATE/caffeinate.pid" ] && kill -0 "$(cat "$STATE/caffeinate.pid")" 2>/dev/null; then
    echo "already holding the Mac awake (pid $(cat "$STATE/caffeinate.pid"))"; return
  fi
  caffeinate -dimsu & echo $! > "$STATE/caffeinate.pid"
  old=$(defaults -currentHost read com.apple.screensaver idleTime 2>/dev/null || echo unset)
  echo "$old" > "$STATE/screensaver-idle.before"
  defaults -currentHost write com.apple.screensaver idleTime -int 0
  nohup sh "$0" watchdog > "$STATE/network-watchdog.log" 2>&1 & echo $! > "$STATE/watchdog.pid"
  note "unattended start: caffeinate -dimsu pid $(cat "$STATE/caffeinate.pid"), screen saver off (was $old), network watchdog pid $(cat "$STATE/watchdog.pid")"
}

watchdog() {
  fails=0
  while :; do
    if ping -c 1 -t 5 1.1.1.1 >/dev/null 2>&1 || ping -c 1 -t 5 8.8.8.8 >/dev/null 2>&1; then
      [ "$fails" -ge 3 ] && note "network back"
      fails=0
    else
      fails=$((fails + 1))
      if [ "$fails" -eq 3 ]; then
        note "network down for 90 s; turning Wi-Fi off and on once"
        osascript -e 'display notification "Network down: retrying Wi-Fi" with title "egypt.islam.museum recording"' 2>/dev/null
        dev=$(networksetup -listallhardwareports | awk '/Wi-Fi/{getline; print $2}')
        [ -n "$dev" ] && networksetup -setairportpower "$dev" off && sleep 5 && networksetup -setairportpower "$dev" on
      fi
    fi
    sleep 30
  done
}

stop() {
  for f in caffeinate watchdog; do
    [ -f "$STATE/$f.pid" ] && kill "$(cat "$STATE/$f.pid")" 2>/dev/null; rm -f "$STATE/$f.pid"
  done
  old=$(cat "$STATE/screensaver-idle.before" 2>/dev/null || echo unset)
  if [ "$old" = "unset" ]; then defaults -currentHost delete com.apple.screensaver idleTime 2>/dev/null
  else defaults -currentHost write com.apple.screensaver idleTime -int "$old"; fi
  note "unattended stop: sleep allowed again, screen saver restored ($old)"
}

case "${1:-check}" in
  check) check ;; start) start ;; stop) stop ;; watchdog) watchdog ;;
  *) echo "usage: $0 check|start|stop"; exit 2 ;;
esac
