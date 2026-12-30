# Victor Cruz: portfolio website spec

Status: **approved by Victor on 2026-12-30**. All sections are built. Left: real content for the placeholders, lab approval, a check on a real phone, and deployment.
Items marked **[Proposed]** are Claude's suggestions. Everything else came from the interview on 2026-12-30.

## 1. Purpose

- **Remember this:** Victor is an engineer turning product manager.
- **Goal now:** get a software engineering role. **Later:** product management.
- **Readers:** recruiters, engineers, product leaders.
- **Voice:** warm and social. Plain, direct sentences.
- **Product story:** ExpandRG (from the resume). Victor saw that his lab loses knowledge when students graduate, and built a tool for it. The site still leads with engineering and does not claim PM job experience.

## 2. The idea: one living line

A single 3D strand runs through the whole page and changes role in each chapter. It starts as an abstract shape, and the research chapter reveals what it is.

| # | Chapter | Color [Proposed] | What the line does |
|---|---|---|---|
| 1 | Opening | Pacific blue (Victor's change) | Swims around the name and bends toward the cursor |
| 2 | Research | Pacific blue | Revealed as a swimming sperm cell; playable |
| 3 | Events | Sunset orange | Turns blue and splits into 500 small swimmers, one per person |
| 4 | Project | Kelp green | Swims around the product screenshot like a picture frame |
| 5 | Travel and music | Pacific blue | Becomes a flight path, then a sound wave |
| 6 | Contact | Pacific blue | Settles into a signature-like flourish |

## 3. Content

**Opening.** Name, plus a plain line. Current text, from Victor's notes, is in `src/content-data/site.ts`.

**Research (Vortex Lab).** Simulations of how frog, bird and toad sperm swim. Victor's part:
- Writes and optimizes simulation code, including parallelization
- Works on cutting the time spent on Stokes flow calculations. CUDA Fortran is off the page until Victor confirms it: the interview said yes, but the resume lists single-threaded lab tests
- Runs simulations, analyzes and visualizes results
- Helps shape the research questions and write the paper
- Creates onboarding material for future students

**Events (CruzHacks, Baskin Day).** From the resume: Sponsorship Lead, then Logistics Director. Leads 4 organizers for a 36-hour event planned for 450-500 people; 6 food vendors on a budget of about $16,600; outreach to 300+ companies. Baskin Day details still needed.

**Project.** [Proposed] ExpandRG, built alone at Cal Hacks: React dashboard, FastAPI/SQLite backend, VS Code extension, 600+ automated tests. PillPal (HackDavis, team) gets a short mention.

**Travel and music.** Places Victor has been, and an embedded Spotify player for his playlist. Nothing plays until the visitor presses play.

**Contact.** Two panels: a message box that opens the visitor's own email app, and a LinkedIn panel. LinkedIn's official badge was tried and its script does not load. GitHub is a smaller link.

**[Proposed]** Technical mentorship appears as a short passage beside the onboarding work, because both are about helping people get unstuck.

## 4. Structure and interaction

- One long page. No separate case study pages.
- **[Proposed]** Research and Project each have a "technical details" section that opens in place, so engineers get depth without slowing recruiters down.
- A resume link stays visible in the corner at all times.
- Scrolling tells the story at normal speed. The page never takes over scrolling.
- The line reacts gently to a cursor or finger.
- **One playable moment**, in Research: visitors change beat speed and wave size and watch the swimmer respond. **[Proposed]** It uses a simplified textbook-style model and carries a visible label: "Illustration, not lab results."

## 5. Visual identity

- Bold, flat, solid color per chapter, based on the Santa Cruz coast.
- Expressive, high-contrast serif for the name only. One sturdy sans serif for everything else.
- No gradients, glass effects, card grids or decorative badges.
- **[Proposed]** starting colors, to be checked on screen and for contrast: fog `#F3EFE6`, Pacific `#123C69`, orange `#F26B2A`, kelp `#1F4D3A`, ink `#14181A`.
- The name uses **Gloock**, chosen by Victor on 2026-12-30. Everything below it uses **Archivo**, because he felt Gloock headings looked AI-made.

### Lessons from the references

Based on the opening screens, plus a short scroll on Daniel D and Shopify.

- Daniel D: one living image, everything else quiet
- Shopify Editions: each chapter has its own world
- Apple: one subject and one short line at a time
- Brian Lovin: facts are fast to scan
- Awwwards: very large type can carry a page

## 6. Technology

- **Astro + TypeScript:** the page is mostly text, so it loads fast.
- **Three.js:** draws the line in one shared canvas.
- **GSAP:** not needed so far. The line already redraws every frame, so it reads the scroll position directly. Add it only if a later chapter needs it.
- **Git**, then **Vercel** for deployment.
- **[Proposed] Leave out React.** There is only one canvas and one small control panel, so React would add weight without much benefit. It can be added later.

## 7. Limits and fallback

- Older phones, and visitors who turn off motion, get a still drawing of the line in every chapter.
- All text is real page text and works without the 3D line.
- Everything works by keyboard, including the playable controls.
- **[Proposed]** targets: Lighthouse 90+ on mobile for performance and accessibility; text contrast at WCAG AA; main content visible within 2.5 seconds; smooth motion on a mid-range phone.

## 8. Lab permission

Only a **general description** of the research is approved.

- No lab output, figures, unpublished findings or paper details on the site.
- Victor has measured speedup numbers, but they stay off the site until the advisor approves them.
- Mentioning that a paper is being written also needs the advisor's OK.

## 9. Needed from Victor

None of these block the first build. Each gets a clearly marked placeholder, never invented content.

1. Advisor's answer on the 2x lab speedup and mentioning the paper
2. Baskin Day role and numbers, and one hard problem he handled at an event
3. A link or screenshots for ExpandRG
4. Places for the travel chapter
5. GitHub link. (Resume PDF, LinkedIn, public email and playlist received.)
6. Photos, with permission from people who are clearly recognizable
7. Mentorship: where, who, and what he did

## 10. Tool notes

- **Higgsfield:** the connected version is read-only and showed 0 credits, so it cannot make images now. The design does not depend on it.
- **frontend-design skill:** not installed in this session. `better-ui` and `animate` are installed and can help with polish.
- **`/goal`:** not among the tools Claude can see here. Section 12 is the checklist instead.

## 11. Build order

Each step ends with a Git checkpoint and a look in the browser.

1. **Look:** opening screen only, with typeface options. *Victor approves.*
2. **Line:** opening and research, including the reveal and playable moment. *Victor approves.*
3. **Rest of the page:** events, project, travel and music, contact
4. **Fallback:** still drawings, phone layout, keyboard use
5. **Real content:** replace placeholders
6. **Test and polish**, then deploy to Vercel when Victor says so

## 12. Done means

- [ ] A new visitor can say what Victor does after 30 seconds
- [ ] The resume opens in one click from anywhere
- [ ] The line reads as one continuous thing from start to finish
- [ ] Every claim is true and approved, with no placeholders left
- [ ] Section 7 targets are met on desktop and phone
- [ ] Victor says it feels like him
