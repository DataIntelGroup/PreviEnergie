// Titre de l'onglet et description, page par page, pour les moteurs de
// recherche et l'historique du navigateur. L'adresse de référence (canonical)
// et l'exclusion de /app et /admin sont dans les en-têtes de vercel.json.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { R } from "./routes";

const HOME = {
  title: "PréviÉnergie : suis ton compteur CIE, évite la coupure",
  description:
    "Prends ton compteur CIE en photo : PréviÉnergie calcule les jours de courant qu'il te reste et te prévient avant la coupure. 14 jours gratuits. Service indépendant, non affilié à la CIE.",
};

const PAGES: Record<string, { title: string; description: string }> = {
  [R.accueilPublic]: HOME,
  [R.connexion]: {
    title: "Se connecter ou créer un compte | PréviÉnergie",
    description: "Connecte-toi à PréviÉnergie avec ton email ou ton numéro de téléphone, ou crée ton compte : 14 jours gratuits pour suivre ton compteur d'électricité.",
  },
  [R.confidentialite]: {
    title: "Confidentialité | PréviÉnergie",
    description: "Quelles données PréviÉnergie enregistre, à quoi elles servent, et comment les récupérer ou les effacer.",
  },
};

/** Met à jour le titre et la description à chaque changement de page. */
export function usePageMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = PAGES[pathname.replace(/(.)\/$/, "$1")] ?? { title: "PréviÉnergie", description: HOME.description };
    document.title = page.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", page.description);
  }, [pathname]);
}
