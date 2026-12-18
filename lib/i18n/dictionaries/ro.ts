import type { Dictionary } from "./en";

export const ro: Dictionary = {
  meta: {
    title: "LINKHAUS — Studio de Web Design și Dezvoltare Web din România",
    description:
      "LINKHAUS proiectează și dezvoltă site-uri personalizate, de înaltă performanță — de la landing page-uri construite în jurul brandului și experiențe web 3D, până la magazine online și platforme full-stack. Din România, pentru clienți din întreaga lume.",
  },
  nav: {
    links: [
      { label: "Proiecte", href: "#work" },
      { label: "Servicii", href: "#services" },
      { label: "Contact", href: "#contact" },
    ],
    cta: "Hai să vorbim",
    toggleMenu: "Deschide meniul",
    language: "Limbă",
  },
  cursor: {
    project: ["Vezi", "Proiectul"],
  },
  projects: {
    label: "Proiecte selectate",
    items: [
      {
        title: "Utopia",
        type: "Site de brand",
        description:
          "Meniu mobile-first cu filtre pe categorii, localizator de restaurante, efecte 3D interactive și animații la scroll",
        tags: ["Next.js", "TypeScript", "Tailwind CSS", "GSAP", "Three.js"],
      },
      {
        title: "eCandidat",
        type: "Platformă de recrutare full-stack",
        description:
          "Platformă de recrutare full-stack, proiectată și dezvoltată integral, cu roluri de candidat și companie: autentificare JWT, gestionarea sesiunilor și protecția rutelor; profiluri dinamice de candidat; un sistem Smart Search bazat pe filtrare multicriterială și scor de compatibilitate; publicare pe Vercel cu domeniu propriu și SSL",
        tags: ["Next.js", "TypeScript", "Tailwind CSS", "Node.js", "Prisma ORM", "PostgreSQL"],
      },
      {
        title: "Site de portofoliu",
        type: "Portofoliu personal",
        description:
          "Un portofoliu editorial, construit în jurul mișcării, pentru un creative developer și analist de date. Combină tipografie cinetică îndrăzneață, 3D interactiv și descărcarea CV-ului dintr-un singur click, ca să iasă în evidență în fața recruiterilor și a clienților.",
        tags: ["Next.js", "TypeScript", "Tailwind CSS", "GSAP", "Three.js"],
      },
      {
        title: "Cuib d'Arte",
        type: "Concept de site",
        description:
          "Art bar: identitate vizuală de hârtie și mașină de scris, flux de evenimente, rezervări de mese, bilingv RO/EN",
        tags: ["Concept", "Identitate vizuală", "i18n"],
      },
      {
        title: "Nocturne",
        type: "Concept de site",
        description:
          "Selector de cocktailuri în funcție de stare, animații cinematice, randări 3D de produs, rezervări",
        tags: ["Concept", "Motion", "3D"],
      },
    ],
  },
  services: {
    label: "Serviciile noastre",
    title: "Site-uri care te transformă în alegerea evidentă.",
    subtitle:
      "Fiecare proiect e gândit să depășească concurența. De la prima impresie la checkout, de la design la infrastructură.",
    livePreview: "Previzualizare live",
    tablistSuffix: "– servicii",
    catalogName: "Servicii de web design și dezvoltare web",
    clusters: [
      {
        title: "Design & Identitate",
        items: [
          {
            title: "Design de landing page",
            detail: "Construit în jurul brandului tău — nu pe un șablon.",
            description:
              "Fiecare layout pornește de la produsul și poziționarea ta, nu de la o temă gata făcută — tipografia, spațierea și ritmul sunt ajustate până când pagina nu poate fi decât a ta.",
          },
          {
            title: "Storytelling vizual & motion design",
            detail: "Coregrafie la scroll, micro-interacțiuni, animație de brand.",
            description:
              "Mișcarea e folosită ca instrument narativ, nu ca decor — apariții legate de scroll, stări la hover și tranziții care ghidează atenția și întăresc ceea ce reprezintă brandul.",
          },
          {
            title: "Experiențe 3D & WebGL",
            detail: "Scene imersive și grafică în timp real, nu doar pagini statice.",
            description:
              "Scene personalizate în timp real, construite cu Three.js și shadere — prezentări de produs, navigare spațială și fundaluri generative care fac un site să pară software, nu un document.",
          },
        ],
      },
      {
        title: "Structură & Navigare",
        items: [
          {
            title: "Arhitectură multi-pagină",
            detail: "Prezentări de produs, cataloage, navigare pe mai multe niveluri.",
            description:
              "Arhitectura informației e planificată înainte de primul ecran — ierarhii clare pentru cataloage, pagini de categorie și conținut pe mai multe niveluri, ușor de navigat pe măsură ce cresc.",
          },
          {
            title: "Sisteme responsive",
            detail: "Construite să arate bine pe orice ecran.",
            description:
              "Layout-uri pe grile fluide și breakpoint-uri reale, nu peticite pentru fiecare dispozitiv — fiecare componentă e testată de la telefoane mici la monitoare ultra-wide.",
          },
        ],
      },
      {
        title: "Comerț & Conturi",
        items: [
          {
            title: "Configurare coș & checkout",
            detail: "Stripe, Shopify, fluxuri personalizate.",
            description:
              "Fluxuri de cumpărare complete pe Stripe, Shopify sau o soluție complet personalizată — logica coșului, reguli de taxe și livrare și un checkout optimizat ca să reducă abandonul.",
          },
          {
            title: "Autentificare & sisteme de conturi",
            detail: "Login, conținut restricționat, abonamente.",
            description:
              "Înregistrare și autentificare securizate, gestionarea sesiunilor și acces pe roluri pentru conținut restricționat sau niveluri de abonament — simple pentru utilizator și solide în spate.",
          },
        ],
      },
      {
        title: "Inginerie & Infrastructură",
        items: [
          {
            title: "Dezvoltare backend & integrări API",
            description:
              "Logică server-side personalizată și integrări cu instrumentele pe care le folosești deja — procesatori de plăți, CRM-uri, analytics și API-uri externe, conectate curat.",
          },
          {
            title: "Design de baze de date & modelarea conținutului",
            description:
              "Scheme și modele de conținut gândite pentru felul în care site-ul va crește de fapt — structurate astfel încât tipuri noi de conținut și funcționalități să se adauge fără o reconstrucție.",
          },
          {
            title: "Optimizare de performanță, SEO & accesibilitate",
            description:
              "Core Web Vitals, markup semantic și audituri de accesibilitate tratate ca parte din dezvoltare, nu ca un gând de după — un site care se poziționează bine și funcționează pentru toată lumea.",
          },
          {
            title: "Suport & iterații după lansare",
            description:
              "Lansarea e începutul, nu finalul — monitorizare continuă, remedieri și iterații pe măsură ce apar date reale de utilizare.",
          },
        ],
      },
    ],
  },
  contact: {
    eyebrow: "Contactează-ne",
    titleLines: ["Hai să creăm", "ceva", "de neuitat."],
    subtitle:
      "Proiectăm și dezvoltăm site-uri rapide și memorabile pentru branduri care vor să iasă în evidență. Spune-ne la ce lucrezi și îți răspundem în cel mult o zi.",
    cta: "Începe un proiect",
    mailSubject: "Proiect nou",
    mailBody:
      "Bună, LinkHaus,\n\nNume / companie:\nDe ce ai nevoie:\nTermen:\nBuget estimativ:\nSite-ul actual (dacă există):\n\nMulțumesc!",
    via: {
      label: "Trimite brief-ul prin",
      gmail: "Gmail",
      outlook: "Outlook",
      app: "Aplicația de email",
      copy: "Copiază adresa de email",
    },
    card: {
      email: "Email",
      copy: "Copiază",
      copied: "Copiat",
      copyLabel: "Copiază adresa de email",
      phone: "Telefon",
      whatsapp: "WhatsApp",
      localTime: "Ora la studio",
      open: "Suntem în studio acum",
      closed: "În afara programului · răspundem dimineață",
      weekend: "Weekend · răspundem luni dimineață",
      location: "România",
      response: "Timp de răspuns",
      responseValue: "În maximum 24 de ore",
    },
    availability: "Disponibili pentru proiecte selectate",
  },
  footer: {
    metaLines: ["STUDIO DE DEZVOLTARE CREATIVĂ", "DIN ROMÂNIA / LUCRĂM CU CLIENȚI DIN TOATĂ LUMEA"],
    navLabel: "Subsol",
    backToTop: "ÎNAPOI SUS",
  },
  notFound: {
    eyebrow: "Eroare 404",
    body: "Camera asta a casei nu există. Pagina poate fi mutată sau linkul e greșit.",
    backHome: "Înapoi acasă",
  },
};
