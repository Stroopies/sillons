// Configuration web du projet Firebase de Sillons (publique par nature : elle identifie le projet, elle ne donne
// aucun droit ; l'accès aux données est réglé par les règles Firestore, voir app/outils/firestore.rules).
export const firebaseConfig = {
  apiKey: 'AIzaSyC2l4ZeQh7sPJ-cOyUegboe_2DWDow6A1k',
  authDomain: 'sillons-d139d.firebaseapp.com',
  projectId: 'sillons-d139d',
  storageBucket: 'sillons-d139d.firebasestorage.app',
  messagingSenderId: '88141177160',
  appId: '1:88141177160:web:5f34a5fbc68ef5710f537d',
};
// SDK modulaire, chargé à la demande (l'appli reste entièrement utilisable sans compte)
export const SDK = 'https://www.gstatic.com/firebasejs/11.0.2/';
