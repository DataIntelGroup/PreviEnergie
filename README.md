# PréviÉnergie

Suivi de la consommation électrique CIE et alerte avant coupure, pour les abonnés en prépayé et en postpayé en Côte d'Ivoire. Service indépendant, non affilié à la CIE.

Référence fonctionnelle : [docs/EXPRESSION_DE_BESOIN.md](docs/EXPRESSION_DE_BESOIN.md) (codes BF-01 à BF-32).

## Architecture

| Partie | Où | Rôle |
|---|---|---|
| Application (PWA) | `src/` | React 19, Vite, Tailwind 4. Mobile d'abord, installable, notifications push. |
| Back-office | `src/admin/` | Chargé à part (`/admin`), réservé aux rôles `admin` et `support`. |
| Moteur partagé | `supabase/functions/_shared/` | `prevision.ts` (consommation, moyenne pondérée, jours restants), `alertes.ts` (règles d'envoi), `reglages.ts` (valeurs par défaut). TypeScript pur, importé par l'app (`@shared/…`) **et** par les fonctions serveur. |
| Base | `supabase/migrations/` | Tables, RLS sur toutes les tables, fonctions du back-office, paiement, stockage des photos. |
| Fonctions Edge | `supabase/functions/*` | `connexion` (numéro et mot de passe), `inscription` (compte créé avec un numéro et un mot de passe, sans SMS : adresse interne `<numéro>@telephone.previenergie.invalid` côté Supabase, profil sans email, alertes par notification ; mot de passe oublié : par le support), `mot-de-passe` (mot de passe oublié), `admin-clients` (actions de l'équipe), `admin-demandes` (paiements à vérifier, codes de mot de passe), `prevision`, `alertes` (tâche horaire), `paiement`, `paiement-notif` (CinetPay), `test-notification`, `supprimer-compte`. |

Points clés :
- La prévision est calculée dans le navigateur pour un affichage immédiat, et sur le serveur chaque heure pour les alertes, avec le même code.
- **Photos, reçus et factures lus sur le téléphone** : `src/lib/lecture.ts` lit le document sur le téléphone (texte d'un PDF avec pdf.js, reconnaissance de caractères sur une image avec Tesseract.js, modèle français téléchargé une fois depuis jsDelivr, ou SMS collé), puis `_shared/lecture-recu.ts` en extrait les chiffres par des règles : montant, kWh, code à 20 chiffres, date, moyen de paiement, détail des taxes (contrôle énergie + taxes = montant) ; pour une facture, période, index (contrôle nouveau − ancien = consommation), total, part fixe, date limite. Les deux bibliothèques ne se chargent qu'à la première lecture. `npm run eval:lecture` mesure la lecture sur les exemples privés de `docs/prive/recus/` (jamais versionnés). L'écran du compteur est lu de la même façon (chiffres seulement, trois passes : photo, noir et blanc, inversée), et l'abonné confirme toujours la valeur.
- Marge de sécurité de 20 % : on suppose 20 % de consommation en plus, l'alerte part un peu tôt.
- Une alerte par type, par cycle de recharge et par canal : garanti par une contrainte unique en base, la ligne est réservée avant l'envoi.
- **Paiement manuel (mode actuel)** : l'app affiche les numéros Wave, Orange Money, MTN MoMo, Moov Money réglés dans le back-office (Réglages, « Paiement manuel » ; un moyen sans numéro est masqué). Le client envoie le montant, puis déclare l'identifiant de la transaction, le montant et le numéro qui a payé (`paiement`, action `declarer`). Les administrateurs reçoivent une notification ; dans « À traiter » (`admin-demandes`), « Reçu : activer » appelle `apply_payment` (30 jours, prolongés depuis l'échéance) et prévient le client ; un refus porte une raison. Une même transaction ne sert qu'une fois (index `payments_reference_unique`). Le parcours CinetPay reste dans le code, en réserve : un paiement CinetPay n'active une offre qu'après revérification du statut, du montant et de la devise.
- **Mot de passe oublié** : la personne demande un code (`mot-de-passe`, action `demander`, réponse identique que le compte existe ou non) ; les administrateurs sont prévenus, génèrent dans « À traiter » un code à 6 chiffres (empreinte seulement en base, 24 h, 5 essais) et l'envoient par WhatsApp au numéro du compte, jamais à un autre. Avec ce code, la personne choisit son nouveau mot de passe sur la page de connexion et se retrouve connectée.
- Les canaux payants (WhatsApp, SMS) ne sont envoyés qu'aux offres qui les incluent, avec consentement enregistré.
- Un canal sans secret configuré est simplement ignoré : l'application fonctionne avec seulement les notifications push et l'email.

## Offres (grille du 2026-12-23)

Pas d'offre gratuite permanente : **14 jours d'essai** à l'inscription (réglable, clé `trialDays`), puis Éco 500 (2 compteurs), Essentiel 1 000 (3 compteurs), Famille / Pro 2 500 (5) ou Entreprise 5 000 FCFA (10) par mois, sans engagement. L'offre Découverte (300 FCFA) a existé quelques heures puis a été retirée (inactive, migration 0008). Essai terminé sans offre payée : **lecture seule**, imposée en base (`is_active_user` → `has_access`) : historique visible, plus de saisie, de lecture photo ni d'alertes. Le code d'offre `gratuit` désigne l'état « sans offre payée » (essai ou lecture seule). Prix et limites se règlent dans le back-office.

## V1 (2026-10-20)

- **Partage de compteur (BF-15)** : le propriétaire invite par email (5 personnes au plus), en « lecteur » ou « contributeur ». L'invité accepte depuis son compte avec le code que le propriétaire lui envoie ; il reçoit les alertes du compteur s'il le souhaite. Règles d'accès : `can_view_meter` / `can_edit_meter` (migration 0006).
- **Facture postpayée (BF-14)** : l'abonné enregistre sa facture CIE (photo ou PDF lu sur le téléphone, ou saisie). On en tire la période (bimestrielle en général), la part fixe (prime fixe et taxes) et le prix réel du kWh, TVA comprise ; l'estimation suivante combine le nouvel index de la facture et les relevés (`_shared/facture.ts`). Aucun barème CIE n'est codé.
- **Bilan hebdomadaire (BF-21)** : chaque lundi à 8 h par défaut (réglable), consommation des 7 derniers jours, évolution et recharges (`_shared/bilan.ts`). Désactivable par l'abonné.

## Actions de l'équipe sur les clients

Réservées aux administrateurs (le support voit tout en lecture seule), dans le back-office :

- **Fiche client** (Utilisateurs, clic sur une ligne ; l'icône bulle ouvre directement l'onglet Message) :
  - **Message** : notification push et/ou email, avec aperçu de la notification et `{prenom}` remplacé ; le nombre d'appareils abonnés est affiché, et un client sans appareil est signalé avant l'envoi.
  - **Gérer** : offre et rôle, prolongation d'essai (+3, +7 ou +14 jours, `admin_extend_trial`), suspension et réactivation, suppression définitive (il faut recopier l'email du client ; un compte de l'équipe doit d'abord repasser en « Utilisateur »).
  - **Profil** : accès (essai, abonné, lecture seule), compteurs, relevés, derniers messages et alertes reçus.
- **Relances** : message à un groupe (essai qui se termine, lecture seule, offre qui expire, sans relevé depuis 3 jours, en essai, abonnés, tous), avec un texte proposé pour chacun, confirmation avant l'envoi et historique des envois. Les heures calmes de chaque client sont respectées par défaut ; les comptes suspendus et l'équipe ne reçoivent jamais de relance.

Tout passe par la fonction `admin-clients` (rôle revérifié côté serveur), règles des groupes dans `_shared/segments.ts` (testées). Chaque envoi est enregistré dans les alertes (type « message », visible par le client dans son historique) et dans le journal. L'email ne part qu'une fois `EMAIL_PROVIDER`, `EMAIL_API_KEY` et `EMAIL_FROM` configurés ; d'ici là, la case est grisée avec l'explication.

Une notification push n'arrive que sur un appareil où le client a activé les notifications (écran Alertes de l'app). Sur iPhone, il faut iOS 16.4 ou plus et l'app installée sur l'écran d'accueil.

## Application installable (PWA)

- **Manifeste** (`vite.config.ts`, publié en `/manifest.webmanifest`) : `id: "/app"` (identité de l'app installée, à ne jamais changer), icônes 192 et 512 (plus une version « maskable » pour Android), fond crème `#fffaf5` pour l'écran de démarrage, orange `#ea580c` pour la barre d'état, raccourcis Relevé et Recharge, `related_applications` pour que Chrome sache dire si l'app est déjà installée. `VITE_SITE_URL` change l'adresse publique (défaut : https://previenergie.vercel.app).
- **`InstallAppButton`** (`src/components/InstallAppButton.tsx`) ne montre « Installer l'application » que si le navigateur a fourni une vraie invite native (`beforeinstallprompt` : Chrome, Edge, Samsung Internet, Opera). Partout ailleurs, il propose « Comment installer » et ouvre le guide du navigateur détecté (`src/lib/install-detect.ts`, testé dans `tests/install.test.ts`) : Safari et autres navigateurs sur iPhone, navigateurs intégrés à WhatsApp, Facebook ou Instagram (ouvrir dans le vrai navigateur), Android, Windows, Mac. Déjà installée : un badge. Les navigateurs qui ne savent pas installer (Firefox sur ordinateur, Safari 16) sont signalés, avec le lien à copier.
- **Service worker** (`src/sw.ts`) : seulement les fichiers de l'application de la version en cours, et les notifications. Aucune donnée n'est mise en cache : Supabase passe toujours par le réseau. Une nouvelle version s'installe en arrière-plan. Trouvée à l'ouverture, avant le moindre geste, elle s'applique aussitôt (la page se recharge une fois) ; sinon elle s'applique quand on quitte l'app, sauf en pleine saisie (formulaire ouvert, relevé, recharge, connexion). Une app restée ouverte vérifie chaque heure et à chaque retour. Un onglet qui demanderait un fichier d'une ancienne version se recharge une fois (`vite:preloadError`) ; Vercel renvoie une vraie 404 pour un fichier `/assets/` disparu au lieu de la page HTML.
- Le service worker n'est actif qu'en production : `npm run prod` construit puis sert le site sur http://localhost:4173 pour le tester (marche aussi dans Windows PowerShell, qui refuse `&&`).

Critères d'acceptation, à vérifier sur appareil réel avant d'annoncer un système comme compatible :

| Appareil | Attendu |
|---|---|
| Android, Chrome | bouton « Installer l'application » → invite native → icône PréviÉnergie, s'ouvre sans barre d'adresse sur `/app` |
| Android, Samsung Internet / Firefox | invite native ou guide du menu, selon le navigateur |
| iPhone, Safari (iOS 16.4+) | « Comment installer » → guide Partager › Sur l'écran d'accueil ; une fois installée, notifications activables dans Alertes |
| iPhone, WhatsApp / Instagram | guide « ouvrir dans le navigateur » et lien à copier |
| Windows, Chrome ou Edge | invite native, app dans le menu Démarrer, fenêtre à part |
| Mac, Safari 17+ / Chrome | guide Fichier › Ajouter au Dock, ou invite native de Chrome |
| Après installation | la page d'accueil affiche le badge « installée » (Chrome), jamais un bouton Installer |
| Nouvelle mise en ligne | l'app installée prend la nouvelle version au retour suivant, sans perdre une saisie en cours |

## Commandes

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # moteur de prévision et règles d'alerte (Vitest)
npm run test:sql     # règles d'accès et fonctions SQL sur un PostgreSQL 18 local jetable
npm run typecheck
npm run build
npm run check        # les trois vérifications d'un coup
```

`npm run test:sql` démarre un PostgreSQL local temporaire (`C:/Program Files/PostgreSQL/18/bin`, ou `PG_BIN`), y imite les rôles et le schéma `auth` de Supabase (avec ses droits par défaut trop larges), applique les migrations et lance les contrôles.

Les fonctions Edge se vérifient avec Deno : `cd supabase/functions && npx -y deno@2 check --config deno.json */index.ts`.

## Mise en ligne

Tout se pilote depuis `.env.local` (modèle : `.env.example`, jamais versionné).

1. **Clés du projet** `doxnpachkxjxxmirybwy` dans `.env.local` :
   - `VITE_SUPABASE_ANON_KEY` : Project Settings > API Keys, clé publique ;
   - `SUPABASE_DB_URL` : bouton Connect > Session pooler (port 5432), avec le mot de passe de la base ;
   - `SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_ACCESS_TOKEN` (jeton personnel : supabase.com/dashboard/account/tokens).
2. `npm run vapid` : clés des notifications push (déjà fait si `VITE_VAPID_PUBLIC_KEY` est rempli).
3. `npm run deploy -- db` : installe la base.
4. `npm run deploy -- auth` : code à 6 chiffres et modèle d'email. Avec `SMTP_*` rempli, branche aussi le service d'email (indispensable avant l'ouverture : l'email intégré de Supabase n'envoie que quelques messages par heure).
5. Renseigner les secrets disponibles (`APP_URL`, email, CinetPay…) puis `npm run deploy -- secrets`.
6. `npm run deploy -- functions` puis `npm run deploy -- cron` (tâche horaire via pg_cron et pg_net, secret dans Vault).
7. Netlify : mettre `NETLIFY_AUTH_TOKEN` (User settings > Applications > Personal access tokens) dans `.env.local`, puis `npm run deploy -- netlify`. Le script crée le site au premier passage, construit l'application, l'envoie, et met à jour `APP_URL`, `APP_ORIGINS` et l'authentification Supabase avec l'adresse publique. Les règles de redirection et d'en-têtes sont dans `public/_redirects` et `public/_headers`.
8. Se connecter une fois à l'application, puis `npm run deploy -- admin ton@email` pour devenir administrateur.

`npm run deploy -- status` résume l'état : migrations, comptes, tâche horaire et ses derniers appels.

### Prestataires (points ouverts de l'expression de besoin)

| Canal | Variables | Remarque |
|---|---|---|
| Email | `EMAIL_PROVIDER` (`resend` ou `brevo`), `EMAIL_API_KEY`, `EMAIL_FROM` | Même prestataire possible pour le SMTP du code de connexion. |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE` | Modèle à faire valider par Meta, un paramètre `{{1}}` pour le texte de l'alerte. |
| SMS | `SMS_PROVIDER` (`orange` ou `twilio`) et ses identifiants | Réservé aux alertes urgentes (réglable dans le back-office). |
| Paiement | `CINETPAY_API_KEY`, `CINETPAY_SITE_ID` | Montants en multiples de 5 FCFA, contrôlé en base. |

## Comptes de test

`npm run comptes:test` crée ou reprend `testeur@previenergie.test` (utilisateur) et `equipe@previenergie.test` (administrateur), profils complétés, et affiche pour chacun un code de connexion valable 10 minutes, sans envoyer d'email. Sur `/connexion` : saisir l'email, puis « J'ai déjà un code ».

Comptes de l'équipe (admin ou support) :

- `npm run comptes:test -- prenom@exemple.com` affiche un code de connexion valable 10 minutes pour ce compte, sans envoyer d'email ni rien modifier.
- `npm run mot-de-passe -- prenom@exemple.com` définit un mot de passe (12 caractères au moins, saisi deux fois, masqué, jamais affiché ni enregistré), pour un compte de l'équipe ou un compte de test (`@previenergie.test`, `@demo.previenergie.test`). Connexion : sur `/connexion`, lien « Se connecter avec un mot de passe » (ou directement https://previenergie.vercel.app/connexion?mdp) Choisis un mot de passe long et unique : Supabase l'accepte d'où qu'il vienne. `npm run demo` recrée les comptes de démo : refaire alors le mot de passe du compte vitrine.

Sans service SMTP, l'email intégré de Supabase n'écrit qu'aux membres de l'organisation Supabase, quelques fois par heure, et contient un lien au lieu du code (le plan gratuit interdit de changer le modèle d'email sans SMTP). L'application accepte les deux.

Le poste de travail est derrière un proxy qui bloque les ports PostgreSQL : `npm run deploy` bascule alors sur l'API de gestion Supabase (HTTPS) avec `SUPABASE_ACCESS_TOKEN`.

## Données de test

`npm run demo` crée 24 clients fictifs comme après deux mois de service : compteurs prépayés et postpayés, relevés (par photo ou saisis), recharges, factures, paiements (dont des refusés), alertes, réponses « As-tu été coupé ? », lectures de photos, un partage et quelques entrées du journal. L'app et les quatre tableaux de bord du back-office sont ainsi remplis. Compte vitrine côté client : `aya.kouassi@demo.previenergie.test` (Famille / Pro, Maison, Boutique partagée, Bureau postpayé) ; son code de connexion est affiché par `npm run comptes:test`.

Tout est repérable : comptes en `@demo.previenergie.test`, paiements `DEMO-…`, journal marqué `demo`. `npm run demo` efface d'abord la démo précédente ; `npm run demo -- vider` efface sans recréer, sans toucher aux vrais comptes. **À vider avant l'ouverture au public**, sinon les tableaux de bord mélangent vrais et faux clients.

Le seuil d'apprentissage est de 3 relevés étalés sur au moins 2 jours (6 h de tolérance) ; la prévision devient « standard » après 7 jours. Pour voir une prévision sans attendre, saisir des relevés en changeant leur date (« Relevé fait plus tôt ? »).
