import { AnimatePresence, motion } from "motion/react";
import type { Advice } from "./round";

/** Jedno zdanie na rundę, do przeczytania kątem oka. */
export default function RoundNow({ advice }: { advice?: Advice }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {advice && (
        <motion.section key={advice.title} className="round-now" role="status" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <h3>{advice.title}</h3>
          {advice.text && <p>{advice.text}</p>}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
