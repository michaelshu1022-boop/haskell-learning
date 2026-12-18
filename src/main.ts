import { createApp } from 'vue';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './styles/tokens.css';
import './styles/global.css';
import App from './App.vue';

// Register GSAP plugins once at app startup
gsap.registerPlugin(ScrollTrigger);
gsap.defaults({
  duration: 0.65,
  ease: 'power3.out',
});

createApp(App).mount('#app');
