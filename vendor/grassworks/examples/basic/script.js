import * as THREE from 'three/webgpu';
import { WebGPURenderer } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import Grassworks from '../../grassworks.min.js';
import CameraControls from './CameraControls.js';

const canvas = document.querySelector('.three-canvas');

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff,0.005)

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 10000);
camera.position.set(0, 5, 5);

const renderer = new WebGPURenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
await renderer.init();

const ambientLight = new THREE.AmbientLight(0xffffff, 1);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 3);
directionalLight.position.set(5, 10, 5);
scene.add(directionalLight);

//GLTF Terrain Sample
// const loader = new GLTFLoader();
// const gltf = await loader.loadAsync('Assets/terrainSample.glb');
// const terrain = gltf.scene.getObjectByProperty('isMesh', true);
// terrain.material.color = new THREE.Color(0x354d12)
// scene.add(gltf.scene);


const geometry = new THREE.PlaneGeometry(1000, 1000);
const material = new THREE.MeshBasicMaterial({ color: 0x354d12 }); 
const terrain = new THREE.Mesh(geometry, material); 
terrain.rotation.x = -Math.PI/2 
scene.add(terrain);

const controls = new CameraControls(camera, document.body);
canvas.addEventListener('click', () => controls.lock());

const grassworks = await Grassworks.create({ camera, scene, renderer, terrain, tileSize: 25, maxDistance: 200, grassAtlas: "Assets/grass-atlas.png" });

const timer = new THREE.Timer();
timer.connect(document);

function animate() {
    timer.update();
    const delta = timer.getDelta();
    controls.update(delta);
    grassworks.update(timer);
    renderer.render(scene, camera);

}

renderer.setAnimationLoop(animate);

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});