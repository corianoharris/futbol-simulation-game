'use client';

import SoccerScoreboard from "@/components/SoccerScoreboard";

export default function Home() {
  return (
    <main className="page">
      <SoccerScoreboard />
      <footer className="site-footer">
        © {new Date().getFullYear()} Coriano Harris. All rights reserved.
      </footer>
    </main>
  );
}
