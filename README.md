# La Pause Coiffure — Site vitrine (Joigny, 89)

Site **statique** (HTML/CSS/JS, sans build) — salon de coiffure homme, enfant et barbier, avec réservation en ligne.
Optimisé SEO local (Joigny / Yonne 89) : Open Graph, JSON-LD `HairSalon` (prestations, équipe, FAQ),
`sitemap.xml`, `robots.txt`, images WebP responsives, barre d'action mobile.

## Structure
```
index.html            Page unique : salon, univers, galerie, carte, équipe, réservation, avis, FAQ, contact
rdv.html              Gestion du rendez-vous par le client (lien e-mail)
espace-coiffeur.html  Planning des coiffeurs (mot de passe)
api/                  Fonctions Vercel de réservation (voir plus bas)
assets/app.css        Styles des pages rdv / espace coiffeur
assets/img/           Images WebP (HD + variantes -800 / -1200, -1600 pour le hero) + og.jpg
assets/originals/     JPG HD originaux (non déployés, cf. .vercelignore)
favicon.svg  robots.txt  sitemap.xml  vercel.json
```
Les anciennes pages (le-salon, prestations, galerie, contact) redirigent en 301 vers les sections de l'accueil.

### Portraits de l'équipe
Déposer `assets/img/marwen.webp` et `assets/img/moncef.webp` (format 4:5) puis remplacer le monogramme
dans la section `#equipe` par une balise `<img>`.

## Déploiement (GitHub → Vercel)
1. `git init && git add . && git commit -m "init LA Pause"`
2. Pousser sur un repo GitHub.
3. Importer le repo dans Vercel.
   - **Framework Preset : Other** (site statique, aucun build)
   - Build Command : *(vide)* · Output Directory : `.` (racine)
4. Vercel sert directement les fichiers. Auto-deploy à chaque push.

## À personnaliser avant mise en ligne (chercher/remplacer)
- **Téléphone** : `03 86 00 00 00` et le lien `tel:+33386000000` (barre mobile)
- **Adresse** : `12 rue Gabriel Cortel` (index.html : contact, footer, JSON-LD)
- **Domaine** : `https://www.lapause-joigny.fr` (balises canonical, OG, sitemap, robots)
- **Tarifs** : `api/_lib/config.js` (réservation) + la carte et le JSON-LD de index.html
- **Avis clients** : exemples à remplacer par de vrais avis
- **og.jpg** : image de partage réseaux sociaux (1200×630) si besoin

## Notes SEO
- 1 `<h1>`, hiérarchie Hn propre, `alt` sur toutes les images.
- Pensez à déclarer le site dans **Google Search Console** et à créer/valider la fiche **Google Business Profile** (lien déjà pointé dans le footer).

## Réservation en ligne

- `api/` : fonctions Vercel (Node, sans dépendance) — `availability`, `book`, `booking`, `admin`, `stripe-webhook`.
- `api/_lib/config.js` : prestations, prix, **durées**, coiffeurs et **horaires** (à ajuster ici).
- `rdv.html` : page client (lien reçu par e-mail) pour annuler (≥ 48 h) ou déplacer.
- `espace-coiffeur.html` : planning du jour par coiffeur, ajout de RDV téléphone, blocages, déplacement/annulation.
- `db/schema.sql` : schéma Postgres (Neon).

Variables d'environnement Vercel :

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | Connexion Neon Postgres (obligatoire) |
| `ADMIN_PASSWORD` | Mot de passe de l'espace coiffeur (obligatoire) |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Envoi des e-mails depuis le Gmail du salon (mot de passe d'application Google) |
| `SALON_EMAIL`, `EMAIL_MARWEN`, `EMAIL_MONCEF` | Destinataires des alertes (par défaut : `GMAIL_USER`) |
| `BREVO_API_KEY`, `MAIL_FROM` | Alternative à Gmail (facultatif) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Paiement en ligne (sans eux, « sur place » uniquement) |

Webhook Stripe : `https://<domaine>/api/stripe-webhook`, événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`.
