# Morrow

A workout web app built around a 3D figure of your own body. Tap a muscle to train it. Press and hold the figure to see an estimate of where your program could take you.

- **Body scan**: a front and a side photo are read on the device (MediaPipe pose, face and hair models, served by this app). Photos are never uploaded or stored. You can also type tape measurements.
- **Projection**: average results for your size, experience, program and calorie target, shown on a stylised figure. It is an estimate, not a promise or medical advice.
- **Program, exercises, meals, calories, progress**: a weekly plan, a workout logger with rest timer, meal builder and charts.
- **Sim mode**: start a workout from the main page and your figure, in gym clothes, does each exercise with the working muscles lit up (red for the main one, amber for those helping). Rests are timed, you set how long they last, and the next set or exercise follows. Regular mode is the checklist.
- **Exercise swaps**: during a workout in either mode, tap Swap when a machine is taken or you have no equipment, and pick another move for the same muscle. It changes that workout only, and each set is logged under the exercise actually done.
- **Weight suggestions**: in both modes, each exercise says what to lift, from the last time it was logged. Reps go up first. When every set reaches the top of its range, the weight goes up by a step you can load. Two short sessions in a row, or three weeks away, bring it down about 10%, and easy weeks hold it. The rules are in `src/logic/advice.js`.
- **Meal scan**: take a photo of a meal, tap each food on it, check the name and set the portion. The food model runs on the device, so photos are never uploaded or stored. The first scan downloads about 38 MB, then it is kept for offline use. Calories are typical values for the portion chosen, not a measurement of the plate.
- **iPhone and iPad**: one column on a phone, two on an upright iPad, three on a sideways iPad.

## Run it
```
npm install
npm run dev      # local
npm test         # logic tests
npm run build    # output in dist/
```
Pushing to `main` builds and publishes to GitHub Pages (Settings > Pages > Source: GitHub Actions).

## Accounts and sync
Accounts use Firebase Authentication and Cloud Firestore. While they are on, people sign in before they can scan, and personal information is only shown when signed in. Signed out, the app is a working demo: a made-up male or female sample person (`src/demo.js`) with a program, logs and meals. Changes to the demo stay in that browser tab and never reach an account. Without a config the app runs without accounts and saves in the browser.
1. Create a Firebase project, enable Email/password sign-in, and create a Firestore database in production mode.
2. Publish the rules in `firestore.rules`. Each account can only read and write its own data.
3. Register a web app and put its config in `src/config.js`. The config is an identifier, not a secret.

Synced: profile and measurements, plan, look, workout logs, weigh-ins, meals. Not synced: body scan and meal photos.

## Food list and model
Foods and their values are in `src/data/foods.js` and `src/data/dishes.js`. The scan can only name foods in that list, and it knows them through `public/food/names.bin`. After adding or renaming a food, rebuild that file with `tools/food_model.py` (the steps are at the top of the script). `npm test` fails if the two don't match.

On 696 photos from the Food-101 validation set, the first guess was right for 66% and one of the first four for 87%. Tapping one food on a full plate is harder than that, so the app shows other guesses and a search.

## Privacy
Never commit photos or exported backups to this repository.

## Credits
Body mesh and shape targets: [MakeHuman](https://github.com/makehumancommunity/makehuman) assets, CC0 1.0. `tools/build_body.py` turns them into `public/assets`.

Muscle shapes, colours and borders: [Écorché](https://github.com/Charleeh/ecorche), CC BY-SA 4.0. Based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0. Changes: the muscles were warped onto the figure and baked into textures. The baked files `flesh.jpg`, `mnorm.jpg`, `snorm.jpg`, `groups.png` and the `relief` array in `body.bin` are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Set `ECORCHE` to the path of `ecorche.glb` to rebuild them.

 Food recognition: [ViTamin-S](https://huggingface.co/jienengchen/ViTamin-S) (MIT), converted to 8-bit weights.

Libraries: three.js (MIT), ONNX Runtime Web (MIT), MediaPipe Tasks Vision with its pose, face and hair models (Apache 2.0), Firebase (Apache 2.0), Figtree (OFL).
Average lean-mass gain in the projection follows [Benito et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7068252/). Resting energy uses Mifflin-St Jeor, and body fat uses the US Navy tape method.
