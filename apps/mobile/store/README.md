# WatchTube Store Preparation

This directory holds store-listing metadata only. No app-store submission, EAS
build, credential creation, or production deployment has been performed.

## Artwork

`assets/` is generated deterministically by the local asset script:

```sh
pnpm --filter @watchtube/mobile assets
```

It writes the 1024px app icon, the adaptive-icon foreground, a 512px splash
mark, a full-size splash reference image, and the favicon. All artwork is pure
black with blue/cyan accents and no external image dependency.

## EAS profiles

`eas.json` defines `development`, `preview`, and `production` build profiles.
Preview and development builds produce internal APKs; production uses the
store-default bundle formats and remote version increments.

Before any build:

1. Authenticate with the owner-approved Expo account (`npx eas-cli login`).
2. Confirm the API origin through the EAS environment or a local
   `EXPO_PUBLIC_API_BASE_URL` that is reachable from the target device.
3. Keep signing credentials, `EXPO_TOKEN`, and API secrets out of the repository.
4. Obtain explicit owner approval for the build and any store upload.

## Listing fields

`metadata.json` contains English and Kinyarwanda descriptions, keywords, and
classification. The following are intentionally unset because they need owner
decisions rather than invented values:

- privacy-policy, support, and marketing URLs
- support email address
- phone/tablet screenshots captured from a physical device or emulator
- content-rating questionnaire answers
- final store category confirmation

## Localization

The app supports English (`en`) and Kinyarwanda (`rw`). The selected language is
persisted on device, and the Account tab exposes a language selector. Store
listings should publish both locales once the Kinyarwanda copy is reviewed by a
native speaker.
