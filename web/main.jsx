import {setApi} from "./api.js";
import Reading from "./Reading.jsx";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { UserManager } from "oidc-client-ts";
import { AuthProvider, useAuth } from "react-oidc-context";
import "./style.css";
import "./shell.css";

const env=import.meta.env;
const live=env.VITE_MODE==="aws";
const appRoot=createRoot(document.getElementById("root"));
function boot(){
const config = {
  authority: env.VITE_AUTHORITY,
  client_id: env.VITE_CLIENT_ID,
  redirect_uri: window.location.origin + "/",
  response_type: "code",
  scope: "openid email",
  disablePKCE: false,
  loadUserInfo: false
};
const manager = new UserManager(config);

function App() {
  const auth = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signedIn = auth.isAuthenticated;
  async function handleClick() {
    setBusy(true);
    try {
      if (error || auth.error) return location.replace(config.redirect_uri);
      if (!signedIn) return await auth.signinRedirect();
      const endpoint = await manager.metadataService.getAuthorizationEndpoint();
      const logout = new URL("/logout", endpoint);
      logout.searchParams.set("client_id", config.client_id);
      logout.searchParams.set("logout_uri", config.redirect_uri);
      await auth.removeUser();
      location.replace(logout.href);
    } catch {
      setError("Connection failed. Check Cognito settings and network.");
      setBusy(false);
    }
  }
  const problem = error || auth.error?.message;
  const waiting = auth.isLoading || busy || !!auth.activeNavigator;
  if (signedIn && !problem) return <Reading key={auth.user.profile.sub} profile={auth.user.profile} token={auth.user.access_token} logout={handleClick} busy={waiting} />;
  return <main className="login">
    <header><b>Room Sense</b><span>PRIVATE</span></header>
    <svg viewBox="0 0 360 112" aria-hidden="true">
      {[0,1,2,3,4,5,6].map(i=><path key={i} fill="none" stroke="#139384" strokeOpacity={1-i*.12} strokeWidth="2" d={'M0 '+(24+i*8)+' Q55 0 120 '+(38+i*7)+' T240 '+(32+i*6)+' T360 '+(25+i*8)}/>)}
    </svg>
    <h1> environment</h1>
    <section aria-live="polite">{problem ? <p role="alert">{problem}</p> :
      <p>Sign in with your invited email address.</p>}</section>
    <button disabled={waiting} onClick={handleClick}>{waiting ? "Working…" : problem ? "Start over" : signedIn ? "Sign out" : "Sign in with Cognito →"}</button>
    <footer>Private environmental monitoring</footer>
  </main>;
}
appRoot.render(
  <AuthProvider userManager={manager} onSigninCallback={() => history.replaceState({}, "", "/")}>
    <App/>
  </AuthProvider>
);
}
if(!live){
 appRoot.render(<Reading preview profile={{sub:"demo",email:"Local demo"}} logout={()=>location.reload()}/>);
}else if(![env.VITE_API_URL,env.VITE_AUTHORITY].every(v=>v?.startsWith("https://"))||!env.VITE_CLIENT_ID){
 appRoot.render(<p>Check the API URL in .env.local,, Cognito and Client ID settings.</p>);
}else{
 setApi(env.VITE_API_URL);boot();
}
