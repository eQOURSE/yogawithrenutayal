plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

apply(plugin = "com.google.gms.google-services")

val firebaseConfigByFlavor = listOf("dev", "staging", "prod").associateWith {
    file("src/$it/google-services.json").isFile
}

tasks.configureEach {
    val googleServicesFlavor = firebaseConfigByFlavor.keys.firstOrNull { flavor ->
        name.startsWith("process${flavor.replaceFirstChar(Char::uppercase)}") &&
            name.endsWith("GoogleServices")
    }
    if (googleServicesFlavor != null && firebaseConfigByFlavor[googleServicesFlavor] == false) {
        enabled = false
    }
}

android {
    namespace = "com.yogawithrenutayal.app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        resValues = true
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.yogawithrenutayal.app"
        minSdk = 29
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    flavorDimensions += "environment"
    productFlavors {
        create("dev") {
            dimension = "environment"
            applicationIdSuffix = ".dev"
            resValue("string", "app_name", "Yoga With Renu Tayal Dev")
        }
        create("staging") {
            dimension = "environment"
            applicationIdSuffix = ".staging"
            resValue("string", "app_name", "Yoga With Renu Tayal Staging")
        }
        create("prod") {
            dimension = "environment"
            resValue("string", "app_name", "Yoga With Renu Tayal")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
