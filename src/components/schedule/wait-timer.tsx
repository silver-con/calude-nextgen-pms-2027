"use client";

import { useEffect, useState } from "react";
import { formatElapsed, TONES, WAIT_AMBER_MINUTES, WAIT_RED_MINUTES } from "@/src/lib/appointment-format";
import { Badge } from "../clinical/ui";

const TICK_MS = 15_000;

/**
 * Whole minutes since `since`, counting on from the server's clock at
 * `loadedAt`, so a wrong clock on this computer doesn't matter.
 */
function useMinutesSince(since: string, loadedAt: string): number {
  const [tick, setTick] = useState({ loadedAt, passed: 0 });
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setTick({ loadedAt, passed: Date.now() - start }), TICK_MS);
    return () => clearInterval(timer);
  }, [loadedAt]);
  const now = Date.parse(loadedAt) + (tick.loadedAt === loadedAt ? tick.passed : 0);
  return Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
}

const tone = (minutes: number) =>
  minutes >= WAIT_RED_MINUTES ? TONES.redSolid : minutes >= WAIT_AMBER_MINUTES ? TONES.amber : TONES.gray;

/** Time in the current step. Amber from 15 minutes, red from 25. Hovering shows the total since check-in. */
export function WaitTimer({
  since,
  checkedInAt,
  loadedAt,
}: {
  since: string;
  checkedInAt: string | null;
  loadedAt: string;
}) {
  const minutes = useMinutesSince(since, loadedAt);
  const total = useMinutesSince(checkedInAt ?? since, loadedAt);
  const text = `${formatElapsed(minutes)} in this step, ${formatElapsed(total)} since check-in`;
  return (
    <Badge className={tone(minutes)}>
      <span title={text} className="font-semibold tabular-nums">
        <span aria-hidden>⏱ {formatElapsed(minutes)}</span>
        <span className="sr-only">{text}</span>
      </span>
    </Badge>
  );
}

/** Minutes in the room, for the room board. */
export function RoomTime({ since, loadedAt }: { since: string; loadedAt: string }) {
  const minutes = useMinutesSince(since, loadedAt);
  return (
    <span className="font-semibold tabular-nums">
      {formatElapsed(minutes)} <span className="sr-only">in the room</span>
    </span>
  );
}
