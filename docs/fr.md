# Joplin

Vos notes et tâches [Joplin](https://joplinapp.org) dans Gladys : tâches ouvertes et en retard par carnet, prochaine échéance, un rappel quand une tâche arrive à échéance, des notes et des tâches créées par scène, et un widget pour les cocher depuis le tableau de bord.

L'intégration passe par l'**API Data** de Joplin (son service « Web Clipper »), sur votre réseau local. Elle lit les titres des notes et les dates des tâches, **jamais le contenu d'une note**, et n'écrit que ce qu'une scène ou le widget demande.

Testée avec le client en ligne de commande de Joplin 3.7.1 ; l'application de bureau offre le même service. Vos retours sont bienvenus.

## Prérequis

- Joplin, **ouvert** : l'application de bureau (Windows, macOS, Linux), ou le client en ligne de commande sur un serveur (`joplin server start`). Joplin fermé, Gladys ne voit rien.
- Le service Web Clipper activé : dans Joplin, **Outils → Options → Web Clipper → Activer le service Web Clipper**. Le jeton est dans **Options avancées**, sur la même page. En ligne de commande : `joplin config api.token` l'affiche.
- Joplin **n'écoute que sur son propre ordinateur** (`127.0.0.1:41184`). Pour que Gladys le joigne, lancez sur cet ordinateur un relais de port, qui ouvre le port 41185 au réseau et transmet les requêtes à Joplin :
  - Linux ou macOS : `socat TCP-LISTEN:41185,fork,reuseaddr TCP:127.0.0.1:41184`
  - Windows (invite de commandes en administrateur) : `netsh interface portproxy add v4tov4 listenport=41185 listenaddress=0.0.0.0 connectport=41184 connectaddress=127.0.0.1`, puis autorisez le port 41185 dans le pare-feu.
  - Si Gladys tourne sur le même ordinateur que Joplin, le relais reste nécessaire : l'intégration tourne dans son propre conteneur.
- Le jeton donne un accès complet à vos notes : n'ouvrez le relais qu'à votre réseau local, jamais à Internet.

## Configuration

Dans Gladys, **Intégrations → Joplin → Configuration** :

- **Adresse de Joplin** : l'ordinateur où tourne Joplin et le port du relais, ex. `192.168.1.50:41185`. Sans port, 41184 est utilisé. Une adresse `https://` derrière un proxy inverse fonctionne aussi.
- **Jeton du Web Clipper** : copié depuis Joplin.
- **Carnets suivis** : un appareil par carnet, sous-carnets compris. Titres ou chemins séparés par des virgules, ex. `Maison, Travail/Projets`. Vide : tous les carnets de premier niveau. 20 au plus.
- **Lire Joplin toutes les** : 5, 15 (par défaut), 30 ou 60 minutes. Les rappels n'attendent pas une lecture.
- **Langue des noms et messages** : français par défaut.

**Tester la connexion** lit Joplin aussitôt et indique le nombre de notes et de carnets, et les carnets suivis introuvables.

## Appareils

Ouvrez **Découverte** et ajoutez les appareils voulus :

- **Joplin** : _Notes_ (nombre de notes et de tâches) et _Dernière note modifiée_ (son titre).
- Un appareil par carnet suivi : _Tâches ouvertes_, _Tâches en retard_ (échéance dépassée) et _Prochaine échéance_ (date et titre de la prochaine tâche à échéance).

Les compteurs suivent chaque lecture, et le nombre de tâches en retard change à l'heure de l'échéance. Les noms des fonctionnalités sont fixés à l'ajout d'un appareil : changez la langue avant.

## Widget du tableau de bord

**Tâches Joplin** affiche deux tuiles (ouvertes, en retard), les tâches ouvertes les plus urgentes (en retard en rouge, puis par échéance) et un bouton **cocher** pour chacune des quatre premières. Réglages : un appareil carnet (vide : toutes les tâches), masquer les compteurs, masquer les boutons. Un bouton ne fait rien si la tâche a changé dans Joplin entre-temps.

## Déclencheurs de scène

**Échéance d'une tâche Joplin** : l'échéance (alarme) d'une tâche ouverte arrive. L'intégration se réveille à l'heure dite, relit la tâche (terminée ou déplacée : pas de rappel), puis déclenche. Filtre : un appareil carnet (vide : tous) ; une tâche d'un sous-carnet suivi porte l'appareil de ce sous-carnet. Variables : titre de la tâche, carnet, échéance (`2026-12-24 18:00`), identifiant de la note.

Une tâche créée ou déplacée moins d'une lecture avant son échéance est annoncée à la lecture suivante. Un rappel que Joplin ou Gladys ne peut pas prendre est retenté pendant six heures, puis abandonné. Les échéances déjà passées à l'installation ne sont pas annoncées.

## Actions de scène

- **Créer une note ou une tâche Joplin** : titre, corps (Markdown, facultatif), carnet (titre ou chemin ; vide : choix de Joplin), _Tâche_, échéance (`2026-12-24 18:00`, `24/12/2026 18:00`, `2026-12-24` pour 9 h, ou `18:00` pour aujourd'hui ou demain) ou échéance dans N minutes. Une échéance en fait une tâche. Sorties : identifiant, titre, carnet.
- **Cocher une tâche Joplin** : la tâche ouverte portant ce titre (majuscules mises à part), dans un carnet ou dans tous ; la plus urgente si plusieurs le partagent. Sorties : identifiant, titre, carnet.

Un échec (carnet inconnu, échéance non comprise, tâche introuvable, Joplin qui ne répond pas) s'affiche en rouge, avec sa raison.

## Exemples de scènes

- La machine à laver termine : créer la tâche « Étendre le linge » à échéance dans 15 minutes.
- **Échéance d'une tâche Joplin** dans le carnet _Maison_ : annoncer le titre de la tâche sur l'enceinte.
- Le capteur de la poubelle la voit sortie : cocher la tâche « Sortir les poubelles ».

## Dépannage

- _Joplin ne répond pas_ : Joplin est-il ouvert, le service Web Clipper actif, le relais lancé et le port ouvert dans le pare-feu ? Depuis un autre ordinateur, `http://<adresse>:41185/ping` doit répondre `JoplinClipperServer`.
- _Joplin a refusé le jeton_ : recopiez-le (Options → Web Clipper → Options avancées).
- _Cette adresse ne répond pas comme Joplin_ : le port mène à un autre service.
- Un carnet manque : vérifiez son titre avec **Tester la connexion** ; un chemin s'écrit `Parent/Enfant`.
- Journaux : **Intégrations → Joplin → Journaux** ; `LOG_LEVEL=debug` pour plus de détails.

## Limites

- Joplin doit être ouvert pour que Gladys le voie : une application de bureau fermée donne « Joplin ne répond pas ».
- Le contenu des notes n'est jamais lu ; étiquettes, pièces jointes et Joplin Cloud ne sont pas utilisés.
- Chaque lecture liste toutes les notes (titres et dates seulement, 100 par requête) : avec des dizaines de milliers de notes, préférez un intervalle plus long.
- Un seul profil Joplin par installation.
- Sans lien avec Joplin ni ses auteurs.
