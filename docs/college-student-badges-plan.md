# Cours Chambertin — Préparation des badges élèves NFC/UHF

## Objectif et ordre de priorité
- **Priorité 1 : cantine**, pointage par contact NFC sur une tablette dédiée.
- **Priorité 2 : portail**, lecture UHF uniquement informative, sans verrouillage ni impact automatique sur les repas.
- Un seul badge hybride NFC 13,56 MHz + UHF européen par élève.
- Badge surveillant autorisé pour le choix manuel classe > élève > validation du repas.

## Attribution des 220 élèves
- Le référentiel est `college_students`, pas une seconde base.
- La méthode principale est l'encodage en série par **scan et écriture**, piloté depuis Gestion Collège.
- L'opérateur choisit une classe une fois. Le système présente les élèves actifs non équipés par ordre alphabétique.
- Après présentation d'un badge vierge, le lecteur/encodeur doit effectuer : identification de la puce, contrôle de doublon, écriture, lecture retour, comparaison octet à octet, association serveur.
- Après confirmation **matérielle et serveur**, afficher une coche verte et passer immédiatement à l'élève suivant. Aucun bouton d'étape suivante ni temporisation.
- Sur erreur : logo rouge, aucune affectation, rester sur le même élève.
- Empêcher la réutilisation d'un badge encore présent sur l'antenne pour encoder le suivant : l'automate doit attendre le retrait puis l'apparition d'une nouvelle carte avant de réarmer, sans action opérateur.
- Reprise après déconnexion : progression dérivée de la base serveur, jamais d'un compteur uniquement local.
- Ni nom, ni prénom, ni classe écrits sur la carte ; uniquement identifiants techniques.
- Méthode secondaire optionnelle : préencodage fabricant + fichier de correspondance NFC/UHF, testé sur échantillons.

## Schéma déjà installé
- `college_students` : référentiel élèves, RLS et accès restreints.
- `college_student_badges` : un badge actif maximum par élève ; unicité des identifiants NFC, EPC UHF et numéro imprimé.
- `verified_at` : obligatoire pour créer une association, pas de création depuis la maquette.
- Aucune association réelle n'est enregistrée avant sélection et validation du matériel.

## Intégration matérielle à spécifier avant achat
Le module navigateur ne doit jamais prétendre écrire dans un badge sans retour de l'encodeur.
Exiger du fabricant :
1. Référence exacte et documentation de la puce hybride.
2. Interface d'écriture/lecture NFC et UHF + pilotes et SDK disponibles.
3. Détection fiable de présence et retrait de carte.
4. Rapport d'écriture NFC et UHF, avec relecture.
5. Cartes préencodées ou identifiants physiques NFC/UHF corrélables sans ambiguïté.
6. Matériel compatible avec l'ordinateur ou tablette choisie.

Un **agent local authentifié** peut assurer la communication USB/série avec le lecteur et obtenir des ordres temporaires du serveur. Aucun secret serveur dans le navigateur ou dans le badge.

## Tests de recette minimum
- Succès NFC/UHF : association une fois, coche verte, avancement automatique.
- Carte non retirée : aucune deuxième affectation.
- Écriture partielle : pas d'affectation, élève inchangé, erreur visible.
- Badge déjà attribué : refus.
- Coupure réseau après écriture : contrôle/reprise sans double affectation.
- Badges successifs au rythme nominal d'un surveillant.
- Vérification d'un échantillon de cartes avec lecteurs cantine NFC et portail UHF.
- Contrôles de droits administration, sauvegarde, journal des actions.

## État
Préparation logicielle et base réalisées ; encodage réel **non activé** tant que l'encodeur n'est pas choisi et testé.
