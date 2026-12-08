import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Our story' };

export default function AboutPage() {
  return (
    <div className="container section narrow prose">
      <h1>Our story</h1>
      <p>
        Pinecrest started in 2014 with one cast iron skillet and a borrowed truck. Today a team of eleven designs, tests and ships gear from a
        small workshop in Bend, Oregon.
      </p>
      <p>
        We make fewer things, and we make them to last: enamel that can take a campfire, wool that stays warm when wet, and canvas that
        softens with every trip.
      </p>
      <p className="muted">Pinecrest Supply Co. is a fictional brand. This store exists to demonstrate FrictionLens usability testing.</p>
    </div>
  );
}
