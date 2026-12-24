# Chambertin Températures — APK kiosque Android

Client Android natif utilisant l’interface de production existante à distance. Android 6 (API 23) minimum, adapté à la Galaxy Tab A 9.7 (2015) mise à jour. Le véritable verrouillage nécessite Android Enterprise en mode propriétaire de l’appareil (Device Owner). L’installation par simple transfert USB ne confère pas cette autorisation. La mise en service ADB est adaptée à une tablette dédiée, neuve ou préparée sans compte ni autre gestionnaire ; Android peut exiger une réinitialisation préalable. Sauvegarder les données et obtenir l’accord du responsable avant toute réinitialisation.

## Installation USB (PC Windows, Linux ou macOS)

1. Télécharger l'APK **signé** et les Android SDK Platform-Tools officiels : https://developer.android.com/tools/releases/platform-tools.
2. Sur la tablette, activer les options développeur et le débogage USB. Brancher, déverrouiller, accepter l'autorisation du PC de gestion.
3. Depuis le répertoire platform-tools, vérifier `adb devices` puis `adb install -r Chambertin_Temperatures_Kiosque.apk`.
4. Avec une tablette dédiée préparée pour le provisionnement, ouvrir `adb shell`, puis dans le terminal Android exécuter `dpm set-device-owner 'fr.chambertin.temperatures/.MainActivity$AdminReceiver'` (les apostrophes sont nécessaires). Enfin taper `exit`. Si Android refuse, arrêter : consulter la documentation du fabricant, ne pas effacer l’appareil sans consentement et sauvegarde. Certains appareils exigent un enrôlement entreprise.
5. Ouvrir Chambertin Températures. Choisir et conserver un mot de passe personnel (10 caractères minimum, aucun mot de passe par défaut). Associer l'application à Gestion Collège via le code de jumelage de Paramètres cuisine. Le jumelage est distinct du mot de passe kiosque.
6. Dans Administration, saisir le mot de passe et sélectionner Activer le verrouillage kiosque. Vérifier la mention Kiosque verrouillé. Le mode limite l'accès aux autres applications, à Accueil/Récents, aux notifications et au débogage USB. Un écran d'accès administrateur reste disponible.
7. Pour maintenance : Administration → mot de passe → Quitter le kiosque. Le verrouillage et les restrictions propres au kiosque sont retirés. Réactiver le kiosque ensuite.

Sur la Galaxy Tab A 2015, vérifier d’abord Paramètres → À propos de la tablette → Informations logiciel : Android 6.0 minimum, de préférence la dernière mise à jour officielle. Mettre à jour Android System WebView ou Chrome avec Google Play. Ne jamais ignorer une erreur de certificat HTTPS.

Le kiosque est le lanceur Android désigné pendant le verrouillage, donc doit revenir après un redémarrage normal et déverrouillage initial éventuel. Tester sur le modèle concret. Maintenir la tablette sur secteur, écran allumé et volume audible. Une coupure d’alimentation, une panne du réseau ou l'arrêt forcé hors du mode kiosque ne sont pas couverts par la sonnerie. La résistance au contournement physique et le retour après redémarrage dépendent du fabricant.

Ne pas publier ou partager la clé de signature APK. Conserver une sauvegarde privée pour les mises à jour (même identifiant et même certificat). Ne pas installer l'APK non signé de CI. Le déploiement web et les réglages existants ne sont pas modifiés.

## Build
Le workflow GitHub Actions compile avec le SDK Android 35 et vérifie l'alignement. Le ZIP de CI contient un APK non signé et l'outil SDK apksigner. Signer hors du dépôt avec une clé privée durable et exécuter `apksigner verify --verbose --print-certs`.
