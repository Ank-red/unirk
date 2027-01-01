/** UNIRK PWA エントリポイント（BeerCSS / Service Worker / Svelte マウント） */

import "beercss";
import "material-dynamic-colors";
import "@ankred/toolkit-ui/styles.css";
import "./app.css";
import { mount } from "svelte";
import { registerSW } from "virtual:pwa-register";
import App from "./App.svelte";

registerSW({ immediate: true });

// BeerCSS のレイアウト規則（body 直下の nav / header / main）に合わせて body へ直接マウントする
mount(App, { target: document.body });
