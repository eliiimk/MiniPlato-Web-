# MiniPlato Web

Une plateforme de mini-jeux multijoueurs en temps réel, conçue pour être fluide, moderne et interactive.

## Fonctionnalités

### Multijoueur (Temps réel)
- **Morpion (Tic-Tac-Toe)** : Le classique indémodable.
- **Puissance 4** : Alignez 4 jetons pour gagner.
- **PFC (Pierre-Feuille-Ciseaux)** : Un duel rapide de réflexes.
- **Lobby Interactif** : Créez ou rejoignez des salons de jeu en un clic.

### Jeux Solo
- **Snake** : Mangez les pommes, grandissez, évitez les murs.
- **Tetris** : Empilez les blocs et complétez les lignes (Design Néon).

### Communication & Social
- **Chatbox Globale** : Discutez avec tout le monde dans le lobby.
- **Chat de Salon** : Chat privé une fois dans une partie.
- **Historique du Chat** : Les nouveaux arrivants voient les derniers messages échangés.
- **Profil** : Historique de vos victoires et défaites.

## Stack Technique

- **Backend** : Node.js & Express
- **Temps Réel** : Socket.IO (WebSockets)
- **Frontend** : Vue.js 3 (Progressive Framework)
- **Design** : TailwindCSS (Glassmorphism & Neon theme)

## Installation & Lancement

1.  **Installation des dépendances** :
    ```bash
    npm install
    ```

2.  **Lancement du serveur** :
    ```bash
    npm run start
    ```
    *Le projet sera accessible sur `http://localhost:3000`*

3.  **Mode Développement** (avec auto-reload) :
    ```bash
    npm run dev
    ```

## Structure du Projet

- `server.js` : Gestion de la logique backend, des salons et de la synchronisation des jeux.
- `public/` : Contient les fichiers frontend (HTML/CSS/JS).
- `public/client.js` : Gestion de l'interface réactive et de la communication Socket.IO côté client.
- `package.json` : Dépendances et scripts du projet.

## Auteur
- **Eli Moktar** - *Développement & Design*
