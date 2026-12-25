plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// google-services.json is gitignored by default (private repo may commit it).
// Apply the plugin only when the file is present so the app still builds
// (foreground ringing) before Firebase is configured.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

android {
    namespace = "cv.roamready.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "cv.roamready.app"
        minSdk = 26
        targetSdk = 34
        versionCode = 7
        versionName = "0.2.4"
    }

    signingConfigs {
        create("release") {
            // Keystore lives OUTSIDE the repo (never committed):
            // ~/workspace/roamready-android-signing/. Password comes
            // from the environment at build time only.
            val ks = file(System.getenv("ROAMREADY_KEYSTORE_PATH")
                ?: "${System.getProperty("user.home")}/workspace/roamready-android-signing/roamready-release.keystore")
            if (ks.exists()) {
                storeFile = ks
                storePassword = System.getenv("ROAMREADY_KEYSTORE_PASSWORD")
                keyAlias = "roamready"
                keyPassword = System.getenv("ROAMREADY_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    // Sidebar (DrawerLayout). Also pulled in transitively by appcompat,
    // declared explicitly so the UI code does not rely on that.
    implementation("androidx.drawerlayout:drawerlayout:1.2.0")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("com.twilio:voice-android:6.11.1")
    implementation("com.google.firebase:firebase-messaging:25.1.0")
    // Runtime-retention annotation artifacts: Firebase registrar classes
    // reference com.google.firebase.annotations.concurrent.* at startup
    // (0.2.3 crashed on launch when the manual packaging excluded them).
    // Declared explicitly so no resolver/packager drops them as
    // "annotation-only". jsr305 (javax.annotation) is referenced by
    // firebase-common/play-services/tink core classes. The dex audit's
    // only other non-framework refs (google-http-client, joda-time) come
    // solely from tink's optional KeysDownloader, which no app or library
    // class references; adding google-http-client would drag in missing
    // guava/opencensus refs, so that optional closure stays excluded.
    implementation("com.google.firebase:firebase-annotations:17.0.0")
    implementation("com.google.errorprone:error_prone_annotations:2.26.0")
    implementation("com.google.code.findbugs:jsr305:3.0.2")
}
