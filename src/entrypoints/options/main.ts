import { mount } from 'svelte';
import App from './App.svelte';
import '../../assets/components.css';
import '../../assets/highlight.css';
import './options.css';

mount(App, { target: document.getElementById('app')! });
