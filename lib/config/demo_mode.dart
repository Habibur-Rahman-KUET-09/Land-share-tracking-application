import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/semantics.dart';

/// A build for recording the demo video (tool/demo, the demo-video
/// workflow): `flutter build web --dart-define=KISTIFY_DEMO=true`. It talks
/// only to the Firebase emulators on this machine, filled with made-up
/// people and payments, never to the real project. Off in every normal
/// build, where none of this runs.
const bool kDemoMode = bool.fromEnvironment('KISTIFY_DEMO');

Future<void> startDemoFirebase() async {
  await Firebase.initializeApp(
    options: const FirebaseOptions(
      apiKey: 'demo-key',
      appId: '1:1:web:1',
      messagingSenderId: '1',
      projectId: 'demo-kistify',
      authDomain: 'demo-kistify.firebaseapp.com',
      storageBucket: 'demo-kistify.appspot.com',
    ),
  );
  await FirebaseAuth.instance.useAuthEmulator('localhost', 9099);
  FirebaseFirestore.instance.useFirestoreEmulator('localhost', 8080);
  await FirebaseStorage.instance.useStorageEmulator('localhost', 9199);
  FirebaseFunctions.instance.useFunctionsEmulator('localhost', 5001);
  // The recorder finds buttons and fields by their labels, which the web
  // build only puts in the page with accessibility on.
  SemanticsBinding.instance.ensureSemantics();
}
