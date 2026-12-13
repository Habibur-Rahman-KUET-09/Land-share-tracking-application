import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'config/demo_mode.dart';
import 'firebase_options.dart';
import 'l10n/app_strings.dart';
import 'providers/auth_provider.dart';
import 'providers/locale_provider.dart';
import 'screens/auth/login_screen.dart';
import 'screens/home/group_list_screen.dart';
import 'screens/notifications/notifications_screen.dart';
import 'services/notification_service.dart';
import 'theme/app_theme.dart';

// A message arriving while the app is in the foreground never shows a
// system banner on its own (unlike background/terminated, which Android
// handles automatically) — these two keys let a global listener show one
// itself and navigate on tap, from outside any particular screen's
// BuildContext.
final navigatorKey = GlobalKey<NavigatorState>();
final scaffoldMessengerKey = GlobalKey<ScaffoldMessengerState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (kDemoMode) {
    await startDemoFirebase();
    runApp(const LandInstallmentApp());
    return;
  }
  try {
    await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  } catch (e) {
    // Without this the app dies before its first frame and the user just
    // stares at a blank screen with no idea why. The usual cause is a
    // platform that hasn't been registered in the Firebase project yet
    // (see DefaultFirebaseOptions), which says exactly that in its message.
    runApp(_StartupFailure(details: '$e'));
    return;
  }
  // NFR "অফলাইনেও যেন basic data entry করা যায় (পরে sync)" — Firestore
  // already persists offline by default on Android/iOS; set explicitly so
  // the intent is documented here rather than relying on the SDK default.
  FirebaseFirestore.instance.settings = const Settings(persistenceEnabled: true);
  NotificationService().onForegroundMessage((message) {
    final notification = message.notification;
    if (notification == null) return;
    scaffoldMessengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Text('${notification.title}\n${notification.body}'),
        action: SnackBarAction(
          label: S.t(navigatorKey.currentContext!, 'notifications'),
          onPressed: () => navigatorKey.currentState?.push(
            MaterialPageRoute(builder: (_) => const NotificationsScreen()),
          ),
        ),
      ),
    );
  });
  runApp(const LandInstallmentApp());
}

/// Shown in place of the app when Firebase itself can't start — deliberately
/// dependency-free (no providers, no l10n, no theme), because none of that is
/// initialized at the point this is needed.
class _StartupFailure extends StatelessWidget {
  final String details;
  const _StartupFailure({required this.details});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.cloud_off, size: 48, color: Color(0xFFA32D2D)),
                const SizedBox(height: 16),
                const Text(
                  'অ্যাপটি Firebase এর সাথে সংযোগ করতে পারেনি।',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Text(
                  details,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF666666)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class LandInstallmentApp extends StatelessWidget {
  const LandInstallmentApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => LocaleProvider()),
        ChangeNotifierProvider(create: (_) => AppAuthProvider()),
      ],
      child: Consumer<LocaleProvider>(
        builder: (context, localeProvider, _) => MaterialApp(
        navigatorKey: navigatorKey,
        scaffoldMessengerKey: scaffoldMessengerKey,
        debugShowCheckedModeBanner: false,
        title: 'Kistify',
        theme: buildAppTheme(),
        // flutter_localizations was a declared dependency doing nothing:
        // without these, every Material widget with built-in text — the
        // date pickers most visibly — rendered in English while the rest of
        // the app spoke Bangla.
        locale: localeProvider.locale,
        localizationsDelegates: const [
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('bn'), Locale('en')],
        // Recent Android targets draw edge-to-edge by default, so content can
        // sit behind the system nav bar unless explicitly inset — one global
        // SafeArea here covers every screen instead of patching each one.
        // top: false — the AppBar already colors/handles the status-bar area
        // itself; padding it away here left that strip unpainted (showing
        // as a plain black bar instead of the app's themed header).
        builder: (context, child) => SafeArea(top: false, child: child!),
        home: const AuthGate(),
        ),
      ),
    );
  }
}

class AuthGate extends StatelessWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AppAuthProvider>();
    if (auth.isLoading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (auth.firebaseUser == null) {
      return const LoginScreen();
    }
    // Signed in to Firebase Auth, but the users/{uid} profile couldn't be
    // read/created (most likely firestore.rules hasn't been deployed to the
    // Firebase console yet, so the default rules deny the read) — show this
    // instead of silently landing on a broken/empty group list.
    if (auth.profile == null && auth.authError != null) {
      return Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.cloud_off, size: 48, color: Theme.of(context).colorScheme.error),
                const SizedBox(height: 16),
                const Text(
                  'প্রোফাইল লোড করা যায়নি। Firestore security rules ডিপ্লয় করা আছে '
                  'কিনা Firebase Console এ চেক করুন (Firestore Database > Rules)।',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  auth.authError!,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => context.read<AppAuthProvider>().refreshProfile(),
                  child: const Text('আবার চেষ্টা করুন'),
                ),
                TextButton(
                  onPressed: () => context.read<AppAuthProvider>().signOut(),
                  child: const Text('সাইন আউট'),
                ),
              ],
            ),
          ),
        ),
      );
    }
    return const GroupListScreen();
  }
}
