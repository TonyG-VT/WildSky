import * as THREE from 'three/webgpu';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

export default class CameraControls {

    constructor(camera, domElement = document.body, options = {}) {

        this.camera = camera;

        this.controls = new PointerLockControls(camera, domElement);

        this.speed = options.speed ?? 30;
        this.acceleration = options.acceleration ?? 8;
        this.deceleration = options.deceleration ?? 6;

        this.moveForward = false;
        this.moveBackward = false;
        this.moveLeft = false;
        this.moveRight = false;
        this.moveUp = false;
        this.moveDown = false;

        this.velocity = new THREE.Vector3();
        this.direction = new THREE.Vector3();
        this.forward = new THREE.Vector3();
        this.right = new THREE.Vector3();
        this.targetVelocity = new THREE.Vector3();

        this._onKeyDown = this._onKeyDown.bind(this);
        this._onKeyUp = this._onKeyUp.bind(this);

        this._setupEvents();
    }

    _setupEvents() {

        document.addEventListener('keydown', this._onKeyDown);
        document.addEventListener('keyup', this._onKeyUp);

    }

    _onKeyDown(event) {

        switch (event.code) {
            case 'KeyW': this.moveForward = true; break;
            case 'KeyS': this.moveBackward = true; break;
            case 'KeyA': this.moveLeft = true; break;
            case 'KeyD': this.moveRight = true; break;
            case 'KeyR': this.moveUp = true; break;
            case 'KeyF': this.moveDown = true; break;
        }

    }

    _onKeyUp(event) {

        switch (event.code) {
            case 'KeyW': this.moveForward = false; break;
            case 'KeyS': this.moveBackward = false; break;
            case 'KeyA': this.moveLeft = false; break;
            case 'KeyD': this.moveRight = false; break;
            case 'KeyR': this.moveUp = false; break;
            case 'KeyF': this.moveDown = false; break;
        }

    }

    lock() {

        if (!this.controls.isLocked) {
            this.controls.lock();
        }

    }

    unlock() {

        if (this.controls.isLocked) {
            this.controls.unlock();
        }

    }

    isLocked() {

        return this.controls.isLocked;

    }

    update(delta) {

        if (!this.controls.isLocked) {
            return;
        }

        this.camera.getWorldDirection(this.forward);

        this.right
            .crossVectors(this.forward, this.camera.up)
            .normalize();

        this.direction.set(0, 0, 0);

        this.direction.addScaledVector(
            this.forward,
            Number(this.moveForward) - Number(this.moveBackward)
        );

        this.direction.addScaledVector(
            this.right,
            Number(this.moveRight) - Number(this.moveLeft)
        );

        this.direction.y += Number(this.moveUp) - Number(this.moveDown);

        if (this.direction.lengthSq() > 0) {
            this.direction.normalize();
        }

        this.targetVelocity
            .copy(this.direction)
            .multiplyScalar(this.speed);

        const smoothing = this.direction.lengthSq() > 0
            ? this.acceleration
            : this.deceleration;

        this.velocity.lerp(
            this.targetVelocity,
            1 - Math.exp(-smoothing * delta)
        );

        this.camera.position.addScaledVector(
            this.velocity,
            delta
        );

    }

    dispose() {

        document.removeEventListener('keydown', this._onKeyDown);
        document.removeEventListener('keyup', this._onKeyUp);

        this.controls.dispose();

    }

}