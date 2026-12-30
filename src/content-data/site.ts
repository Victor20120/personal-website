// Facts shown on the site. null means Victor hasn't supplied it yet, and the
// page shows a marked placeholder instead of an invented value.
export const site = {
  name: ['Victor', 'Cruz'],
  intro:
    'I’m an undergraduate researcher at UC Santa Cruz, studying computer science with a minor in statistics. I’m also a director at CruzHacks, where I lead the logistics and sponsorship teams. I love building specialized tools around what I do.',
  // Hidden until there is a version without the phone number and lab speedup.
  resumeUrl: null as string | null,
  email: 'victor.a.cruz10@gmail.com',
  linkedinUrl: 'https://www.linkedin.com/in/victor4',
  githubUrl: null as string | null,
  spotifyEmbedUrl:
    'https://open.spotify.com/embed/playlist/0C4cf5sgw5bgIz8G5DHuhf?utm_source=generator&theme=0&si=d5c67f8ee304445d' as string | null,
  expandRgUrl: null as string | null,
  places: [
    { name: 'Union Square', photo: '/photos/union-square.webp', alt: "Macy's lit up with wreaths and a Christmas tree" },
    { name: 'Salesforce Park', photo: '/photos/salesforce-park.webp', alt: 'Skyscrapers above the park amphitheater' },
    { name: 'Pier 7', photo: '/photos/pier-7-place.webp', alt: 'A wooden pier leading to the Transamerica Pyramid' },
    { name: 'Embarcadero', photo: '/photos/embarcadero-place.webp', alt: 'The waterfront and the Bay Bridge' },
  ],
};
