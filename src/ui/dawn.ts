// The loading page and title share one illustration. The ship keeps its proportions
// when the cloud sea stretches, including when a tablet turns on the title screen.
import { readParams } from '../core/params.ts';
import './dawn.css';

const clouds = `
<defs>
  <linearGradient id="bank" x2="0" y2="1">
    <stop stop-color="#fff3cf"/><stop offset=".24" stop-color="#f6d6c2"/>
    <stop offset=".65" stop-color="#d9b6b6"/><stop offset="1" stop-color="#a898ab"/>
  </linearGradient>
  <linearGradient id="near" x2=".18" y2="1">
    <stop stop-color="#ffebc8"/><stop offset=".14" stop-color="#f6c7b6"/>
    <stop offset=".58" stop-color="#b298ac"/><stop offset="1" stop-color="#6b749f"/>
  </linearGradient>
  <linearGradient id="shade" x2=".15" y2="1">
    <stop stop-color="#b09db6"/><stop offset="1" stop-color="#53658c"/>
  </linearGradient>
  <radialGradient id="light" cx=".49" cy=".55" r=".46">
    <stop stop-color="#fff2b8" stop-opacity=".49"/><stop offset=".32" stop-color="#ffcc91" stop-opacity=".23"/>
    <stop offset="1" stop-color="#ffe4c0" stop-opacity="0"/>
  </radialGradient>
  <path id="plume" d="M0 0C45 1 63-14 97-9Q121-24 147-21C179-42 217-54 260-39
    Q343-88 441-16L550 0C379-13 165 14 0 0Z"/>
  <path id="star" d="M0-13Q1-1 9 0Q1 1 0 13Q-1 1-9 0Q-1-1 0-13Z"/>
</defs>
<g fill="#fff6d7">
  <use href="#star" x="744" y="115"/><use href="#star" x="1442" y="160"/>
  <use href="#star" x="102" y="224"/><use href="#star" x="270" y="93"/>
  <use href="#star" x="837" y="337"/>
  <circle cx="120" cy="190" r="2"/><circle cx="97" cy="240" r="3"/><circle cx="731" cy="91" r="2"/>
  <circle cx="714" cy="119" r="3"/><circle cx="1418" cy="169" r="3"/><circle cx="1306" cy="57" r="2"/>
</g>
<g fill="#fff2da">
  <use href="#plume" transform="translate(-85 179) scale(.93 .72)" opacity=".44"/>
  <use href="#plume" transform="translate(595 143) scale(.5 .3)" opacity=".48"/>
  <use href="#plume" transform="translate(440 225) scale(.84 .3)" opacity=".5"/>
  <use href="#plume" transform="translate(1240 247) scale(1.3 1.2)" opacity=".52"/>
  <use href="#plume" transform="translate(461 478) scale(.99 .56)" opacity=".64"/>
  <use href="#plume" transform="translate(613 519) scale(.64 .32)" opacity=".77"/>
  <use href="#plume" transform="translate(721 550) scale(.69 .16)" opacity=".6"/>
</g>
<path fill="url(#bank)" d="M0 381Q122 354 186 416Q232 413 251 452C312 418 381 447 409 499
  Q451 479 509 514Q559 513 578 539Q614 530 646 553Q714 548 746 582L870 591Q903 578 940 589
  Q986 560 1044 574Q1109 516 1181 550C1193 512 1247 501 1275 517Q1335 440 1412 466
  C1446 418 1558 393 1600 404V1000H0Z"/>
<path fill="url(#bank)" d="M0 548Q72 421 231 496Q278 480 320 519
  C386 489 451 529 459 557Q546 556 577 594Q613 588 652 618Q666 609 693 621
  Q756 601 792 626Q861 626 884 644Q930 622 978 625C1003 593 1074 590 1104 611
  Q1174 565 1232 594Q1271 552 1337 576C1384 518 1462 535 1473 553Q1507 475 1600 503V1000H0Z"/>
<path fill="url(#near)" d="M0 540C60 485 192 498 233 573Q299 540 345 604
  Q465 570 509 664C569 657 663 697 690 738C716 701 797 691 853 731
  Q891 694 946 726Q1039 652 1163 702Q1203 664 1274 677
  C1323 593 1435 596 1490 619Q1545 561 1600 560V1000H0Z"/>
<path fill="url(#near)" d="M0 688C58 601 172 579 244 636Q313 625 359 701
  C418 656 564 689 596 768Q643 745 698 785C737 744 825 754 859 807
  Q887 793 917 807C965 751 1064 742 1117 799Q1164 767 1232 788Q1275 721 1331 729
  Q1383 648 1481 688C1505 643 1571 625 1600 636V1000H0Z"/>
<rect width="1600" height="1000" fill="url(#light)"/>
<g fill="#fff2cd" opacity=".72">
  <use href="#plume" transform="translate(363 706) scale(.84 .21)"/>
  <use href="#plume" transform="translate(700 665) scale(.97 .16)"/>
  <use href="#plume" transform="translate(937 722) scale(.89 .18)"/>
</g>
<path fill="url(#near)" d="M0 659Q109 621 181 721Q245 712 265 768Q345 717 445 785
  C492 766 568 798 584 845Q645 801 714 832Q737 822 767 831Q819 810 868 880
  C911 839 984 843 1008 857Q1042 825 1099 842C1177 790 1265 841 1283 865
  Q1307 835 1351 839C1389 761 1452 737 1529 773Q1552 724 1600 725V1000H0Z"/>
<path fill="url(#shade)" d="M0 714Q119 654 160 780Q230 740 280 814C395 756 476 835 482 884
  Q585 864 648 940C690 878 858 898 892 960Q947 916 1100 946Q1184 862 1298 908
  Q1340 845 1404 864Q1467 764 1571 821L1600 813V1000H0Z"/>
<path fill="#314978" opacity=".41" d="M0 811Q89 796 122 884Q189 833 262 893Q382 812 492 948
  Q586 919 655 1000H0ZM1042 1000Q1180 913 1261 964Q1309 915 1390 932C1418 866 1531 836 1600 881V1000Z"/>`;

const ferry = `
<defs>
  <linearGradient id="wood" x2=".16" y2="1">
    <stop stop-color="#d47b46"/><stop offset=".48" stop-color="#874741"/>
    <stop offset=".84" stop-color="#522c37"/><stop offset="1" stop-color="#382b44"/>
  </linearGradient>
  <linearGradient id="brass" x2=".32" y2="1">
    <stop stop-color="#fff9c7"/><stop offset=".28" stop-color="#ffd288"/><stop offset=".47" stop-color="#d59148"/>
    <stop offset=".67" stop-color="#a25636"/><stop offset=".9" stop-color="#f0ae53"/><stop offset="1" stop-color="#ffe18c"/>
  </linearGradient>
  <linearGradient id="cloth" x2=".74" y2="1">
    <stop stop-color="#ffffe2"/><stop offset=".48" stop-color="#fce9b8"/>
    <stop offset=".8" stop-color="#cb9365"/><stop offset="1" stop-color="#975740"/>
  </linearGradient>
  <radialGradient id="silk" cx=".18" cy=".24" r=".87">
    <stop stop-color="#9ee2d6"/><stop offset=".49" stop-color="#359caa"/>
    <stop offset=".83" stop-color="#215675"/><stop offset="1" stop-color="#293356"/>
  </radialGradient>
  <radialGradient id="shade" cx=".2" cy=".29" r=".8">
    <stop stop-color="#ffedaf" stop-opacity=".35"/><stop offset=".46" stop-color="#f2b385" stop-opacity="0"/>
    <stop offset=".8" stop-color="#4e2744" stop-opacity=".21"/><stop offset="1" stop-color="#36243f" stop-opacity=".5"/>
  </radialGradient>
  <path id="aerostat" d="M98 245C98 116 272 40 486 40C708 40 869 121 869 238
    C869 358 707 435 486 435C268 435 98 363 98 245Z"/>
  <g id="patch">
    <path fill="#c96740" d="M0 0L59-3L65 42L6 46Z"/>
    <path fill="none" stroke="#ffe1a1" stroke-width="2.4" stroke-dasharray="6 5" d="M6 5L54 3L59 37L11 40Z"/>
  </g>
  <g id="porthole">
    <circle r="15" fill="url(#brass)" stroke="#532b2c" stroke-width="3"/>
    <circle r="10" fill="#324e5e"/><path fill="#ffefb2" d="M-9 2Q-6-9 5-8Q-4-3-9 2"/>
  </g>
  <g id="wing" stroke-linejoin="round">
    <path fill="url(#cloth)" stroke="#7d4338" stroke-width="7" d="M0 0Q89-33 237-154
      Q232-73 173-37L174-26Q124 10 73 13L65 23Q29 26 0 18Z"/>
    <path fill="none" stroke="#bd743a" stroke-width="5" d="M6 7Q117-6 237-154M16 11Q111 6 173-37M29 10L73 13"/>
    <path fill="none" stroke="#ffe287" stroke-width="6" d="M0 0Q89-33 237-154"/>
  </g>
  <g id="fan">
    <circle r="84" fill="none" stroke="#522c37" stroke-width="12"/>
    <circle r="84" fill="none" stroke="url(#brass)" stroke-width="7"/>
    ${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" fill="url(#brass)" stroke="#704135"
      stroke-width="3" d="M-7 5C-30-34-35-77 5-76C30-76 39-54 24-47Q8-39 7 6Z"/>`).join('')}
    <circle r="22" fill="url(#brass)" stroke="#693737" stroke-width="4"/>
    <circle r="9" fill="#ffed97"/>
  </g>
</defs>

<!-- Far side, then the hanging cables running behind the balloon. -->
<use href="#wing" transform="translate(647 527) scale(.91 .76)"/>
<use href="#fan" transform="translate(786 573) scale(.59 .96) rotate(15)"/>
<path stroke="#523849" fill="none" stroke-width="5" d="M130 273L244 586M278 326L328 593M634 355L597 578M812 290L720 551"/>
<path stroke="#cf8847" stroke-width="5" fill="none" d="M277 331Q442 510 680 328"/>
<use href="#aerostat" fill="url(#silk)" stroke="#ffecac" stroke-width="5"/>
<g fill="url(#cloth)">
  <path d="M330 57C172 129 170 354 329 418C261 409 211 383 195 369C100 310 109 158 211 104Q260 69 330 57Z"/>
  <path d="M636 55C773 130 798 327 642 418Q716 409 766 375C874 312 870 172 780 111Q712 69 636 55Z"/>
</g>
<path stroke="#653c41" stroke-width="3" fill="none" opacity=".45" d="M437 41C340 125 321 340 430 432
  M546 42C671 145 662 337 546 432M214 102C108 166 111 297 195 369M780 111C872 185 864 320 766 375"/>
<path fill="#fff6cb" opacity=".69" d="M104 228C123 85 433-5 704 76C499 31 181 87 104 228Z"/>
<path fill="none" stroke="#743f3a" stroke-width="9" d="M98 245Q480 335 869 238"/>
<path fill="none" stroke="url(#brass)" stroke-width="5" d="M98 242Q480 332 869 235"/>
<use href="#patch" transform="translate(300 155) rotate(-18)"/>
<use href="#patch" transform="translate(658 319) rotate(20) scale(.77)"/>
<use href="#patch" transform="translate(597 89) rotate(28) scale(.52)"/>
<use href="#aerostat" fill="url(#shade)"/>
<g stroke-linecap="round" fill="none">
  <g stroke="#683741" stroke-width="12">
    <path id="bands" d="M329 58C159 152 185 375 329 419M637 56C796 151 797 339 642 417"/>
  </g>
  <use href="#bands" transform="translate(-3 -1)" stroke="#ecbb70" stroke-width="4"/>
  <path stroke="#482e3a" stroke-width="6" d="M213 275L176 568M213 275L351 603M747 266L584 615M747 266L751 537
    M487 296L351 603M487 296L584 615"/>
  <path stroke="#f3b36d" stroke-width="2" d="M210 275L173 568M210 275L348 603M744 266L581 615M744 266L748 537
    M484 296L348 603M484 296L581 615"/>
  <path stroke="#734440" stroke-width="4" d="M214 278Q373 411 487 293Q604 403 745 268"/>
</g>
<g fill="url(#brass)" stroke="#713739" stroke-width="4">
  <circle cx="213" cy="265" r="18"/><circle cx="746" cy="262" r="18"/>
  <path d="M462 432L468 456H513L520 432Z"/>
</g>
<g transform="translate(486 232)">
  <circle r="78" fill="#254663" stroke="url(#brass)" stroke-width="10"/>
  <circle r="62" fill="none" stroke="#da9755" stroke-width="3" stroke-dasharray="3 8"/>
  <path fill="url(#brass)" d="M-46-46L0-20L46-46L20 0L46 46L0 20L-46 46L-20 0Z"/>
  <path fill="#fff4b8" d="M0-94L19-17L69 0L19 17L0 94L-19 17L-69 0L-19-17Z"/>
  <path fill="url(#brass)" d="M0-94L19-17L0 0L-19 17L0 94L19 17L0 0L-19-17Z"/>
  <circle r="12" fill="#c7603b" stroke="#ffe9a2" stroke-width="5"/>
</g>

<!-- Cabin on the raised stern deck, pennant, bow and side rails. -->
<path stroke="#713634" stroke-width="6" fill="none" d="M682 484V381"/>
<path fill="#db6041" d="M685 383C732 396 745 352 806 378L769 390L797 408C741 383 737 431 685 417Z"/>
<path fill="#ffcd80" d="M685 389Q707 395 727 383L731 414Q709 424 685 417Z"/>
<g stroke="#653742" stroke-width="6" stroke-linejoin="round">
  <path fill="url(#wood)" d="M579 479L736 455L758 574L580 585Z"/>
  <path fill="#285574" d="M562 489Q573 432 634 439L725 431Q750 432 767 462Z"/>
  <path fill="#ffdf8c" stroke="#ad663a" d="M597 500L635 496L637 534L597 537ZM652 494L686 490L689 527L653 531ZM704 487L733 484L738 521L708 525Z"/>
  <path fill="none" stroke-width="3" d="M614 495L616 537M668 493L671 528M718 486L722 524"/>
</g>
<path fill="none" stroke="#ffcf7c" stroke-width="6" d="M562 489L767 462"/>
<path fill="url(#wood)" d="M55 545Q300 586 552 571L560 547L800 515L778 603Q647 679 358 651L130 615Z"/>
<path fill="none" stroke="#56323a" stroke-width="7" d="M142 574L139 516M211 591L211 548M320 603L320 563
  M421 607V567M517 603V565M553 591V557M139 516Q283 589 553 557"/>
<path fill="none" stroke="#f5bc6f" stroke-width="4" d="M139 514Q283 587 553 555"/>
<path fill="url(#wood)" stroke="#4d2f3f" stroke-width="7" d="M69 547Q277 639 542 600
  L582 564L798 525Q782 626 652 680Q455 734 241 692Q149 677 69 547Z"/>
<path fill="#2d5368" d="M145 591Q430 668 744 583L697 635Q455 716 187 645Z"/>
<path fill="none" stroke="url(#brass)" stroke-width="10" stroke-linejoin="round"
  d="M70 547Q277 639 542 600L582 564L798 525M126 598Q439 695 739 591M192 653Q422 723 680 645"/>
<path fill="none" stroke="#613342" stroke-width="17" stroke-linecap="round" d="M120 580L22 511"/>
<path fill="none" stroke="#f7be74" stroke-width="7" stroke-linecap="round" d="M120 575L22 506"/>
<path fill="none" stroke="#734346" stroke-width="4" d="M25 509Q96 537 136 519M25 509Q83 608 172 644"/>
<g fill="#ffdc88" stroke="#884438" stroke-width="4"><circle cx="24" cy="510" r="10"/><circle cx="139" cy="514" r="10"/></g>
${[244, 315, 386, 457, 528, 599].map((x, i) => `<use href="#porthole" x="${x}" y="${[644, 653, 657, 657, 651, 642][i]}"/>`).join('')}
<path stroke="#edac5a" stroke-width="9" fill="none" d="M208 607Q217 665 262 697M595 564Q566 642 554 695"/>
<use href="#wing" transform="translate(729 562)"/>
<use href="#wing" transform="translate(290 691) scale(.46 -.35)"/>
<use href="#wing" transform="translate(531 685) scale(.58 -.38)"/>
<path fill="url(#wood)" stroke="#61303b" stroke-width="6" d="M615 633L735 600L766 650L643 676Z"/>
<use href="#fan" transform="translate(737 630) scale(.67 1) rotate(-12)"/>`;

function image(viewBox: string, drawing: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBox}" preserveAspectRatio="none">${drawing}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const sky = image('1600 1000', clouds);
const ship = image('1000 800', ferry);

export function mountDawn(screen: HTMLElement): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'aw-dawn';
    backdrop.setAttribute('aria-hidden', 'true');
    const sea = document.createElement('div');
    sea.className = 'aw-dawn-clouds';
    sea.style.backgroundImage = sky;
    const galleon = document.createElement('div');
    galleon.className = 'aw-dawn-ferry';
    galleon.style.backgroundImage = ship;
    backdrop.append(sea, galleon);
    screen.prepend(backdrop);
}

// Module evaluation runs before the game waits for graphics and the player's save.
// Leave the initial HTML status and its pulse intact even if the module cannot load.
const loading = typeof document === 'undefined' ? null : document.getElementById('aw-loading');
if (loading) {
    // A reload goes straight to the saved beat. Keep the first loading
    // card in place so the title doesn't jump sideways before play resumes.
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const params = readParams(location.search);
    const stretch = !params.visits && !params.standins && !params.place && (!params.part || params.part === 'pick');
    const excerpt = import.meta.env.DEV && params.place === 'direction.ferry';
    if (navigation?.type !== 'reload' || !(stretch || excerpt)) mountDawn(loading);
}
