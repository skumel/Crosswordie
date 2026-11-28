# Crosswordie 🟩🟦🟨

**Clueless Crossword × Wordle Deduction** — An original, offline-first Android puzzle game built with **Kotlin** and **Jetpack Compose (Material 3)**.

## 📥 Download APK
- **[Download Latest `Crosswordie-v1.1.0.apk` from Releases](https://github.com/skumel/Crosswordie/releases/latest)**
- Or download [`Crosswordie-v1.0.apk`](./Crosswordie-v1.0.apk) (always updated to the latest build) directly from the repository root.

---

## 🎮 Gameplay Features
- **Clueless Crossword + Wordle Deduction:** Tap any Across or Down word slot in the 5×5 or 6×6 crossword grid to load it into the active 5-guess Wordle panel below.
- **The Cascade Hook 🔒:** When you solve a word, it locks into the crossword grid. Every intersecting letter shared with unsolved perpendicular words automatically appears as a **Green Hint** (unlocked in Easy & Medium so you can freely play multi-word openers, and locked in Hard Mode)—plus any Green letter you find in your active word lights up on the grid and ghosts into your next guess row!
- **Hints, Free Letters & Give Up 💡:**
  - **3-Word Hint:** Shows 3 candidate words that fit your current clues (including the exact answer)—tap one to load it right into your guess row!
  - **Free Letter:** Permanently unlocks an unrevealed letter you haven't already guessed Green (prioritizing intersections to help two words at once).
  - **Give Up:** Voluntarily reveal a tough word for 0 points (`+1 Strike`) while still unlocking its intersecting letters so you can always finish the board.
- **Steep Fewer-Tries Scoring & Endless Hint Rewards:** Earn massive points for solving words on your 1st or 2nd try, plus earn **bonus Hints in Endless Mode** on 1st-try solves, Cascade auto-solves, and cleared boards!
- **3 Difficulty Levels:**
  - **Easy:** `5×5 Grid • 6 Words • Unlocked Green Hints • 1 Starter Letter • 3 Hints`
  - **Medium:** `6×6 Grid • 6–7 Words • Unlocked Green Hints • 2 Hints (1.25x Points)`
  - **Hard:** `6×6 Dense Grid • 7–8 Words • Locked Letters • 1.5x Points • 1 Hint`
- **Expanded 14,300+ Offline Dictionary:** Curated 3- to 6-letter English vocabulary including singular & plural nouns, names of people, places, and everyday objects—100% offline with zero network dependencies.
