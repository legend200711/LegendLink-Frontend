plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Without this file the app builds and runs, but can't be woken while closed. See docs/ANDROID_APP.md.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

val signingFile = System.getenv("ANDROID_SIGNING_FILE")

android {
    namespace = "com.legendshangout.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.legendshangout.app"
        minSdk = 26
        targetSdk = 36
        versionCode = (System.getenv("ANDROID_VERSION_CODE") ?: "1").toInt()
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        versionName = "1.0.$versionCode"
    }
    signingConfigs {
        if (signingFile != null) create("own") {
            storeFile = file(signingFile)
            storePassword = System.getenv("ANDROID_SIGNING_PASSWORD")
            keyAlias = "legends"
            keyPassword = System.getenv("ANDROID_SIGNING_PASSWORD")
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.getByName(if (signingFile != null) "own" else "debug") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.fragment:fragment-ktx:1.8.9")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("com.google.firebase:firebase-messaging:25.0.1")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test.uiautomator:uiautomator:2.3.0")
}
