import type { Metadata } from "next";

const title = "Révise les maths du Bac en t'amusant | Novlearn";
const description =
  "Progresse en maths pour le Bac avec des exercices adaptatifs, des révisions personnalisées et des duels gratuits.";
const canonicalUrl = "https://novlearn.fr/accueil";

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: canonicalUrl,
  },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "Novlearn",
    title,
    description,
    url: canonicalUrl,
    images: [{ url: "/icons/icon-512x512.png", width: 512, height: 512 }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/icons/icon-512x512.png"],
  },
};

export default function AccueilLayout({ children }: { children: React.ReactNode }) {
  return children;
}
