/** A count with a small muted "/<all>" behind it; the "/<all>" is left out when there is nothing to reach. */
export function OutOfCount({ count, outOf }: { count: number | string; outOf: number }) {
  return (
    <>
      {count}
      {outOf > 0 && <small className="out-of">/{outOf}</small>}
    </>
  );
}
