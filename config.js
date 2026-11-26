/* Configuration de « Prise d'âmes ».

   POUR ACTIVER LE PARTAGE ENTRE TÉLÉPHONES (voir l'étape 2 du guide) :
   remplacez les valeurs entre guillemets ci-dessous par celles données par Firebase,
   puis enregistrez le fichier et remettez le dossier « site » en ligne.

   Tant que les valeurs « COLLEZ_ICI » restent en place, l'application fonctionne en
   mode démonstration : les données restent sur le téléphone et ne sont partagées avec personne.

   Ce fichier ne contient aucun mot de passe. La sécurité repose sur les comptes
   et sur les règles Firebase. */
window.PRISE_CONFIG = {
  firebase: {
    apiKey: "COLLEZ_ICI",
    authDomain: "COLLEZ_ICI",
    projectId: "COLLEZ_ICI",
    storageBucket: "COLLEZ_ICI",
    messagingSenderId: "COLLEZ_ICI",
    appId: "COLLEZ_ICI"
  },

  /* Texte affiché au-dessus du titre (facultatif). */
  unite: "Peloton musique · Service général",

  /* Facultatif : si les comptes ont été créés avec des adresses du type
     identifiant@exemple.org, écrivez ici « exemple.org » pour que l'on puisse
     se connecter en tapant seulement « identifiant ». Laissez vide sinon. */
  domaineIdentifiant: ""
};
