**Setting Up Firebase Project**
This Guide will cover creating a Firebase project, setting up Google OAuth and using Firestore DB
---
**Creating a Firebase Project**

- Visit https://firebase.google.com
- Click Get Started in Console
- Click Create New Firebase Project
- Click through the prompts.
- Call the project `ai-project-lab`
---
**Setting Up Google OAuth**

- Go to Security → Authentication
- Go to Sign-in method tab
- Click Add new providor
- Select Google and tick enable, make the public facing name the same as your Firebase project name `ai-project-lab` from earlier and add your email as the support email.
- Go to Authentication → Settings → Authorised Domains
- Click Add domain and add `127.0.0.1` as a custom domain, this is our dev server, later in the course when we deploy our sites you will need to add those URL's here as well. If you dont add dev server/deployment URL's OAuth wont accept requests from those domains.
---
**Setting Up FireStore DB**

- Databases & Storage → Firestore → Create Database
- Select Standard Edition → Next
- Location → Singapore → Next
- Start in test mode → Create
---
**Generating Firebase Config**
- Go to Settings (top left) → General → Your Apps → Web (</> icon)
- Use the same nickname as your project name `ai-project-lab'
- **Don't** tick setup hosting we will do this later
- **Don't** run `npm install`
- When your ready to start integrating OAuth and Firestore come back here and copy the import/config code, but replace `import { initializeApp }...` with `import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";` and remove `import { getAnalytics }...`, the TODO comments and `const analytics = getAnalytics(app);` It should look like the one below when finished.

```
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx,
  authDomain: "xxxxxxxxxxxxxxx.firebaseapp.com",
  projectId: "xxxxxxxxxxxxxxx",
  storageBucket: "xxxxxxxxxxxxxxx.firebasestorage.app",
  messagingSenderId: "xxxxxxxxxxxxxx",
  appId: "1:xxxxxxxxxxxx:web:xxxxxxxxxxxxxx",
  measurementId: "G-xxxxxxxxxx"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
```
- When you have finished editing it, paste it into your script.js then include index.html, style.css and script.js as context for Claude as part of your inital prompt for integrating Firebase OAuth.
