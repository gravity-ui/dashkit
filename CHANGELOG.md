# Changelog

## [11.0.1](https://github.com/gravity-ui/dashkit/compare/v11.0.0...v11.0.1) (2026-12-15)


### Bug Fixes

* publish DashKit v11 through release.yaml & configure trusted publishing ([#354](https://github.com/gravity-ui/dashkit/issues/354)) ([9f04dde](https://github.com/gravity-ui/dashkit/commit/9f04dde4a95695e7882b3615ba4156c5d870bdab))

## [11.0.0](https://github.com/gravity-ui/dashkit/compare/v10.5.2...v11.0.0) (2026-11-17)


### ⚠ BREAKING CHANGES

* the @gravity-ui/uikit peer dependency is now ^8.0.0.
* the widget overlay menu is the uikit 8 Menu: g-menu / g-menu-item buttons instead of g-dropdown-menu, no switcher wrapper element, and it does not close on ancestor scroll.
* React 16 and 17 are no longer supported: the react and react-dom peers are ^18.0.0 || ^19.0.0, as uikit 8 requires.
* the @gravity-ui/icons peer dependency is now ^2.20.0.
* the build is compiled to ES2022.

### Features

* compile to ES2022 like uikit 8 ([#341](https://github.com/gravity-ui/dashkit/issues/341)) ([9070260](https://github.com/gravity-ui/dashkit/commit/90702605120130dee95b9298161372f2748b710a))
* update to uikit 8 ([#342](https://github.com/gravity-ui/dashkit/issues/342)) ([42e649b](https://github.com/gravity-ui/dashkit/commit/42e649b3926674de80a4df5857528806cc528a47))


### Bug Fixes

* make the public types and the overlay menu work for DashKit 11 consumers ([#345](https://github.com/gravity-ui/dashkit/issues/345)) ([2290147](https://github.com/gravity-ui/dashkit/commit/22901470ea49472a091604e48762238b1eeeb1af))


### Performance Improvements

* replace lodash with es-toolkit ([#340](https://github.com/gravity-ui/dashkit/issues/340)) ([31c0422](https://github.com/gravity-ui/dashkit/commit/31c0422587f2afeabe353b33f786e89d094a54cb))

## [10.5.2](https://github.com/gravity-ui/dashkit/compare/v10.5.1...v10.5.2) (2026-10-06)


### Bug Fixes

* refine action panel item styling ([#326](https://github.com/gravity-ui/dashkit/issues/326)) ([8becfa0](https://github.com/gravity-ui/dashkit/commit/8becfa037392c255e9627bdd69083fe22ce68403))

## [10.5.1](https://github.com/gravity-ui/dashkit/compare/v10.5.0...v10.5.1) (2026-10-05)


### Bug Fixes

* support touch dragging between groups ([ba00312](https://github.com/gravity-ui/dashkit/commit/ba0031283ca7d99db24bd2e12eba9223313372c9))

## [10.5.0](https://github.com/gravity-ui/dashkit/compare/v10.4.4...v10.5.0) (2026-10-02)


### Features

* refresh action panel editing UI ([#322](https://github.com/gravity-ui/dashkit/issues/322)) ([ed48204](https://github.com/gravity-ui/dashkit/commit/ed4820422270ca44a2069cae7c862b1aff9fa7e7))

## [10.4.4](https://github.com/gravity-ui/dashkit/compare/v10.4.3...v10.4.4) (2026-09-17)


### Bug Fixes

* debounce passive grid width commit ([#320](https://github.com/gravity-ui/dashkit/issues/320)) ([9654f78](https://github.com/gravity-ui/dashkit/commit/9654f784f4a84406c206af141b63d089b3bb0dfd))

## [10.4.3](https://github.com/gravity-ui/dashkit/compare/v10.4.2...v10.4.3) (2026-09-03)


### Bug Fixes

* synchronize controlled layout before child render ([#318](https://github.com/gravity-ui/dashkit/issues/318)) ([ef23803](https://github.com/gravity-ui/dashkit/commit/ef238031c53a35499f11323342f45c7cfde22122))

## [10.4.2](https://github.com/gravity-ui/dashkit/compare/v10.4.1...v10.4.2) (2026-09-02)


### Bug Fixes

* Avoid React renders during passive grid resize ([#316](https://github.com/gravity-ui/dashkit/issues/316)) ([9dfe5ba](https://github.com/gravity-ui/dashkit/commit/9dfe5ba48fe684bdcbd1da93690ed28970c0b3e7))

## [10.4.1](https://github.com/gravity-ui/dashkit/compare/v10.4.0...v10.4.1) (2026-08-12)


### Performance Improvements

* avoid quadratic accumulator rebuilds in item params ([#314](https://github.com/gravity-ui/dashkit/issues/314)) ([39305d6](https://github.com/gravity-ui/dashkit/commit/39305d68c8da69d0896c413dab4d08e428ca5b04))

## [10.4.0](https://github.com/gravity-ui/dashkit/compare/v10.3.0...v10.4.0) (2026-07-27)


### Features

* LLM-ready README validation + docs in npm tarball ([#312](https://github.com/gravity-ui/dashkit/issues/312)) ([0224e9b](https://github.com/gravity-ui/dashkit/commit/0224e9b67e46647c1e38bd71162e79ffee48bc9c))

## [10.3.0](https://github.com/gravity-ui/dashkit/compare/v10.2.0...v10.3.0) (2026-06-17)


### Features

* add event callback ([#310](https://github.com/gravity-ui/dashkit/issues/310)) ([cfae380](https://github.com/gravity-ui/dashkit/commit/cfae3808209124225d81e7e317e4446bedfb67cd))

## [10.2.0](https://github.com/gravity-ui/dashkit/compare/v10.1.3...v10.2.0) (2026-06-05)


### Features

* support React 19 in peerDependencies ([#308](https://github.com/gravity-ui/dashkit/issues/308)) ([5c7c807](https://github.com/gravity-ui/dashkit/commit/5c7c807c2a7e7b17d8b3e793e98e2a8cee62989b))

## [10.1.3](https://github.com/gravity-ui/dashkit/compare/v10.1.2...v10.1.3) (2026-04-23)


### Bug Fixes

* remove invisible global items params from calculations ([#306](https://github.com/gravity-ui/dashkit/issues/306)) ([a8782fd](https://github.com/gravity-ui/dashkit/commit/a8782fdadb2ad7176a778a5556d01b80c605ef6d))

## [10.1.2](https://github.com/gravity-ui/dashkit/compare/v10.1.1...v10.1.2) (2026-04-06)


### Bug Fixes

* drag items between groups ([#303](https://github.com/gravity-ui/dashkit/issues/303)) ([4721e0e](https://github.com/gravity-ui/dashkit/commit/4721e0ef1cc097c5be5d9e4940c14d1852fd412d))

## [10.1.1](https://github.com/gravity-ui/dashkit/compare/v10.1.0...v10.1.1) (2026-03-31)


### Bug Fixes

* allow drag & resize GridItems after change edit mode ([#301](https://github.com/gravity-ui/dashkit/issues/301)) ([fe0a3ac](https://github.com/gravity-ui/dashkit/commit/fe0a3ac0112c48eda47e9ad63e8fb1d708e8b297))

## [10.1.0](https://github.com/gravity-ui/dashkit/compare/v10.0.0...v10.1.0) (2026-03-24)


### Features

* add memoized group layout to reduce re-renders during dnd ([#298](https://github.com/gravity-ui/dashkit/issues/298)) ([49a14e1](https://github.com/gravity-ui/dashkit/commit/49a14e1ee320cf4e3ce7854156979f2aa908361c))

## [10.0.0](https://github.com/gravity-ui/dashkit/compare/v9.3.2...v10.0.0) (2026-02-13)


### ⚠ BREAKING CHANGES

* global type refactoring ([#296](https://github.com/gravity-ui/dashkit/issues/296)) ([b5f7409](https://github.com/gravity-ui/dashkit/commit/b5f74099b53f8ada2b6456a3dafad4f24acc9755))

* `getItemsMeta` **return type**: the `getItemsMeta` method of the `Dashkit` component now always returns an array (previously could return `undefined`) ([#277](https://github.com/gravity-ui/dashkit/issues/277)) ([8036d77](https://github.com/gravity-ui/dashkit/pull/277/changes/8036d777faeee6351f2cb8de00854da06bcb0024))

* **grid layout calculation**: updated the algorithm for calculating height and width of grid items ([#279](https://github.com/gravity-ui/dashkit/issues/279)) ([31feaa9](https://github.com/gravity-ui/dashkit/pull/279/changes/31feaa96b880a94956c97a2444cda7c82aafbae1))

* **ref type change**: changed the ref type in `renderer` and `placeholderRenderer` plugin functions. Now requires `React.RefCallback` instead of `React.RefObject` ([#280](https://github.com/gravity-ui/dashkit/issues/280)) ([7627301](https://github.com/gravity-ui/dashkit/pull/280/changes/7627301a3cb0e2077d39e54d1b0795d4f6cbc587))

* **renderer functions signature**: removed `isPlaceholder` flag from the arguments of `renderer` and `placeholderRenderer` plugin functions ([#284](https://github.com/gravity-ui/dashkit/issues/284)) ([675c3d4](https://github.com/gravity-ui/dashkit/commit/675c3d412cd61f8706ef67a9063107b369dcde99))


## [9.3.2](https://github.com/gravity-ui/dashkit/compare/v9.3.1...v9.3.2) (2026-01-29)


### Bug Fixes

* **build:** treeshakability and correct types for commonjs ([#294](https://github.com/gravity-ui/dashkit/issues/294)) ([55df800](https://github.com/gravity-ui/dashkit/commit/55df8008936ffeeb2bb499bbf64643163316a791))

## [9.3.1](https://github.com/gravity-ui/dashkit/compare/v9.3.0...v9.3.1) (2025-12-25)


### Bug Fixes

* **OverlayControls:** support iconSize prop usage with renderIcon ([#289](https://github.com/gravity-ui/dashkit/issues/289)) ([3afa93c](https://github.com/gravity-ui/dashkit/commit/3afa93cb72c6751e18fb4a404e2268c1e8677185))

## [9.3.0](https://github.com/gravity-ui/dashkit/compare/v9.2.0...v9.3.0) (2025-12-25)


### Features

* **OverlayControls:** support className and rendIcon props ([#286](https://github.com/gravity-ui/dashkit/issues/286)) ([f68b174](https://github.com/gravity-ui/dashkit/commit/f68b174d8f5f513b992b7304b2fded70b7948e3a))

## [9.2.0](https://github.com/gravity-ui/dashkit/compare/v9.1.4...v9.2.0) (2025-11-11)


### Features

* support globalItems in config ([#268](https://github.com/gravity-ui/dashkit/issues/268)) ([efaddf1](https://github.com/gravity-ui/dashkit/commit/efaddf1d812698938d9d268a98517029e5654121))

## [9.1.4](https://github.com/gravity-ui/dashkit/compare/v9.1.3...v9.1.4) (2025-10-31)


### Bug Fixes

* eslint curly rule ([#272](https://github.com/gravity-ui/dashkit/issues/272)) ([dea968f](https://github.com/gravity-ui/dashkit/commit/dea968f7654b5a643c9545c75f9b5a4624546e89))

## [9.1.3](https://github.com/gravity-ui/dashkit/compare/v9.1.2...v9.1.3) (2025-10-23)


### Bug Fixes

* **OverlayControls:** add static context for updateDropdownMenuItems ([#270](https://github.com/gravity-ui/dashkit/issues/270)) ([554646f](https://github.com/gravity-ui/dashkit/commit/554646f08f44725c0e87ff8c868d816bc09be432))

## [9.1.2](https://github.com/gravity-ui/dashkit/compare/v9.1.1...v9.1.2) (2025-10-20)


### Bug Fixes

* **OverlayControls:** update dropdown menu ([#267](https://github.com/gravity-ui/dashkit/issues/267)) ([e72787f](https://github.com/gravity-ui/dashkit/commit/e72787f9eed9e33773ce33417e39ea613a3c7a10))

## [9.1.1](https://github.com/gravity-ui/dashkit/compare/v9.1.0...v9.1.1) (2025-06-17)


### Bug Fixes

* add `aria-label` for overlay dropdown ([#228](https://github.com/gravity-ui/dashkit/issues/228)) ([ad261d7](https://github.com/gravity-ui/dashkit/commit/ad261d7e76c4796798aa6a5354e5b80771d3b9cd))

## [9.1.0](https://github.com/gravity-ui/dashkit/compare/v9.0.0...v9.1.0) (2025-04-08)


### Features

* add qa to Text plugin ([#258](https://github.com/gravity-ui/dashkit/issues/258)) ([0ebeb13](https://github.com/gravity-ui/dashkit/commit/0ebeb1378ec32d14b84b8419ec436dcf8f53d540))

## [9.0.0](https://github.com/gravity-ui/dashkit/compare/v8.26.1...v9.0.0) (2025-03-12)


### ⚠ BREAKING CHANGES

* move to uikit v7 ([#253](https://github.com/gravity-ui/dashkit/issues/253))

### Features

* move to uikit v7 ([#253](https://github.com/gravity-ui/dashkit/issues/253)) ([5a1cff0](https://github.com/gravity-ui/dashkit/commit/5a1cff07c3d1d406e24d0dd6c63dc61991335db0))

## [8.26.1](https://github.com/gravity-ui/dashkit/compare/v8.26.0...v8.26.1) (2025-02-27)


### Bug Fixes

* firefox groups drag n drop ([#255](https://github.com/gravity-ui/dashkit/issues/255)) ([fd0eeb5](https://github.com/gravity-ui/dashkit/commit/fd0eeb59226dbec5979b151c5cd48eff2e56c28d))

## [8.26.0](https://github.com/gravity-ui/dashkit/compare/v8.25.0...v8.26.0) (2025-01-29)


### Features

* add item class name export ([#251](https://github.com/gravity-ui/dashkit/issues/251)) ([d6302d4](https://github.com/gravity-ui/dashkit/commit/d6302d4a3158a94c3ac293aee1f2edc16c218337))

## [8.25.0](https://github.com/gravity-ui/dashkit/compare/v8.24.3...v8.25.0) (2025-01-28)


### Features

* add onItemFocus and onItemBlur handlers ([#249](https://github.com/gravity-ui/dashkit/issues/249)) ([95d4578](https://github.com/gravity-ui/dashkit/commit/95d45782399c96f9ff2c892d3e9063289e03712b))

## [8.24.3](https://github.com/gravity-ui/dashkit/compare/v8.24.2...v8.24.3) (2025-01-14)


### Bug Fixes

* **Title:** export all constants from Title ([#247](https://github.com/gravity-ui/dashkit/issues/247)) ([9ce38b0](https://github.com/gravity-ui/dashkit/commit/9ce38b0949c4049938e612fcd577c0e0c4dfaee1))

## [8.24.2](https://github.com/gravity-ui/dashkit/compare/v8.24.1...v8.24.2) (2025-01-13)


### Bug Fixes

* **Title:** change default lineHeight multiplier ([#244](https://github.com/gravity-ui/dashkit/issues/244)) ([f9df9e3](https://github.com/gravity-ui/dashkit/commit/f9df9e3e98d3919dad740b4741f413336e459486))

## [8.24.1](https://github.com/gravity-ui/dashkit/compare/v8.24.0...v8.24.1) (2025-01-13)


### Bug Fixes

* **Title:** return class component ([#243](https://github.com/gravity-ui/dashkit/issues/243)) ([091a4f6](https://github.com/gravity-ui/dashkit/commit/091a4f633928121d692609daaff8455957fd1bcf))

## [8.24.0](https://github.com/gravity-ui/dashkit/compare/v8.23.0...v8.24.0) (2025-01-13)


### Features

* **Title:** add title font customization ([#241](https://github.com/gravity-ui/dashkit/issues/241)) ([51fbb91](https://github.com/gravity-ui/dashkit/commit/51fbb91888c8e64750ecf6aa3431709797839a5d))

## [8.23.0](https://github.com/gravity-ui/dashkit/compare/v8.22.1...v8.23.0) (2024-12-18)


### Features

* add groups support for mobile layout ([#227](https://github.com/gravity-ui/dashkit/issues/227)) ([c43b6b7](https://github.com/gravity-ui/dashkit/commit/c43b6b712559dab79f75f63e5f96d4fdee3e6362))

## [8.22.1](https://github.com/gravity-ui/dashkit/compare/v8.22.0...v8.22.1) (2024-12-17)


### Bug Fixes

* **GridLayout:** fix condition of reload ([#237](https://github.com/gravity-ui/dashkit/issues/237)) ([a3ddaae](https://github.com/gravity-ui/dashkit/commit/a3ddaaeb6f9e19af7e623e5e0c16463ece44a48b))

## [8.22.0](https://github.com/gravity-ui/dashkit/compare/v8.21.1...v8.22.0) (2024-12-17)


### Features

* **PluginTitle:** add xl size ([#235](https://github.com/gravity-ui/dashkit/issues/235)) ([7e1ab84](https://github.com/gravity-ui/dashkit/commit/7e1ab84f59d090404d3eae555bd1e61434e2648a))

## [8.21.1](https://github.com/gravity-ui/dashkit/compare/v8.21.0...v8.21.1) (2024-12-17)


### Bug Fixes

* markdown error text ([#233](https://github.com/gravity-ui/dashkit/issues/233)) ([24b8d0f](https://github.com/gravity-ui/dashkit/commit/24b8d0f24ffcc8c7a4235ab10b89b390709f6a22))

## [8.21.0](https://github.com/gravity-ui/dashkit/compare/v8.20.2...v8.21.0) (2024-12-16)


### Features

* add updated reloadItems method ([#231](https://github.com/gravity-ui/dashkit/issues/231)) ([d86441c](https://github.com/gravity-ui/dashkit/commit/d86441cac8f49ab302a39b2ba2484b1a21dcb6e5))

## [8.20.2](https://github.com/gravity-ui/dashkit/compare/v8.20.1...v8.20.2) (2024-12-05)


### Bug Fixes

* add dnd context in dashkit with groups if there is no dnd wrapper presented ([#225](https://github.com/gravity-ui/dashkit/issues/225)) ([bffa7a0](https://github.com/gravity-ui/dashkit/commit/bffa7a02eb312c596b0a2dba09629b0862d7c58c))

## [8.20.1](https://github.com/gravity-ui/dashkit/compare/v8.20.0...v8.20.1) (2024-11-21)


### Bug Fixes

* onDropDragOver type property fo dragged item ([#222](https://github.com/gravity-ui/dashkit/issues/222)) ([b3cd7db](https://github.com/gravity-ui/dashkit/commit/b3cd7dbe7a09a67bab463b2319dc871db08eb580))

## [8.20.0](https://github.com/gravity-ui/dashkit/compare/v8.19.1...v8.20.0) (2024-11-21)


### Features

* pass gridLayout setting for each group ([#220](https://github.com/gravity-ui/dashkit/issues/220)) ([f148978](https://github.com/gravity-ui/dashkit/commit/f148978861c9dc95598d87c24c1110773a7d3fa2))

## [8.19.1](https://github.com/gravity-ui/dashkit/compare/v8.19.0...v8.19.1) (2024-11-14)


### Bug Fixes

* getPreparedCopyItemOptions prop usage ([#218](https://github.com/gravity-ui/dashkit/issues/218)) ([083a1bf](https://github.com/gravity-ui/dashkit/commit/083a1bf9592b0f12f8e7b03bc43274db158d2c3f))

## [8.19.0](https://github.com/gravity-ui/dashkit/compare/v8.18.0...v8.19.0) (2024-11-14)


### Features

* add support of onCopyFulfill prop & extract getPreparedCopyItemOptions prop from context ([#216](https://github.com/gravity-ui/dashkit/issues/216)) ([ee58616](https://github.com/gravity-ui/dashkit/commit/ee58616649c33797b7849f9b83a701e2cc7f033c))

## [8.18.0](https://github.com/gravity-ui/dashkit/compare/v8.17.4...v8.18.0) (2024-10-30)


### Features

* extend grid properties ([#212](https://github.com/gravity-ui/dashkit/issues/212)) ([bb5cb0d](https://github.com/gravity-ui/dashkit/commit/bb5cb0d7e3bdcd8d98b2014180c24f5fc7a263cc))

## [8.17.4](https://github.com/gravity-ui/dashkit/compare/v8.17.3...v8.17.4) (2024-10-11)


### Bug Fixes

* enable pointer-events: none only when widget is dragged out from container ([#210](https://github.com/gravity-ui/dashkit/issues/210)) ([8c79564](https://github.com/gravity-ui/dashkit/commit/8c795640d57fb914b1be51f69981fc5bb404573f))

## [8.17.3](https://github.com/gravity-ui/dashkit/compare/v8.17.2...v8.17.3) (2024-10-04)


### Bug Fixes

* item life cycle callbacks for mobile ([#208](https://github.com/gravity-ui/dashkit/issues/208)) ([c429fb7](https://github.com/gravity-ui/dashkit/commit/c429fb7e62c053a0727ebe5af9e86ed68e16d097))

## [8.17.2](https://github.com/gravity-ui/dashkit/compare/v8.17.1...v8.17.2) (2024-09-27)


### Bug Fixes

* add memorizing some props in MobileLayout ([#206](https://github.com/gravity-ui/dashkit/issues/206)) ([1f410a5](https://github.com/gravity-ui/dashkit/commit/1f410a5522971aafa2cc0abdc9c6664d69da092f))

## [8.17.1](https://github.com/gravity-ui/dashkit/compare/v8.17.0...v8.17.1) (2024-09-23)


### Bug Fixes

* make targetId in PreparedCopyItemOptionsArg optional ([#203](https://github.com/gravity-ui/dashkit/issues/203)) ([c8c0a83](https://github.com/gravity-ui/dashkit/commit/c8c0a83f7c70a4e2de59208d40378fc4fc827a4a))

## [8.17.0](https://github.com/gravity-ui/dashkit/compare/v8.16.0...v8.17.0) (2024-09-23)


### Features

* add targetId and targetInnerId to options on copy item ([#201](https://github.com/gravity-ui/dashkit/issues/201)) ([3739a79](https://github.com/gravity-ui/dashkit/commit/3739a794e99a382e18c8af852f5166f3dcf02627))

## [8.16.0](https://github.com/gravity-ui/dashkit/compare/v8.15.3...v8.16.0) (2024-09-19)


### Features

* add dashkit reload plugins method ([#199](https://github.com/gravity-ui/dashkit/issues/199)) ([078bf73](https://github.com/gravity-ui/dashkit/commit/078bf73583134e09e3800abb4a9eba62d55752a1))

## [8.15.3](https://github.com/gravity-ui/dashkit/compare/v8.15.2...v8.15.3) (2024-09-18)


### Bug Fixes

* unfocus item when overlay button or menu item is clicked ([#197](https://github.com/gravity-ui/dashkit/issues/197)) ([b0b6b9a](https://github.com/gravity-ui/dashkit/commit/b0b6b9aa3fba6f8a15a76313320f91f917c58249))

## [8.15.2](https://github.com/gravity-ui/dashkit/compare/v8.15.1...v8.15.2) (2024-09-17)


### Bug Fixes

* group render props typing ([#193](https://github.com/gravity-ui/dashkit/issues/193)) ([4ca030b](https://github.com/gravity-ui/dashkit/commit/4ca030b940f59ebb356b52b7e9fce46de01f45ff))

## [8.15.1](https://github.com/gravity-ui/dashkit/compare/v8.15.0...v8.15.1) (2024-09-17)


### Bug Fixes

* resize element handler ([#194](https://github.com/gravity-ui/dashkit/issues/194)) ([5506c56](https://github.com/gravity-ui/dashkit/commit/5506c562af1549559e568f60b483dbb3eea39a28))

## [8.15.0](https://github.com/gravity-ui/dashkit/compare/v8.14.1...v8.15.0) (2024-09-16)


### Features

* add wrapTo method for action panel items ([#191](https://github.com/gravity-ui/dashkit/issues/191)) ([1dab089](https://github.com/gravity-ui/dashkit/commit/1dab089424e22de753d40fce9471693402c394d7))

## [8.14.1](https://github.com/gravity-ui/dashkit/compare/v8.14.0...v8.14.1) (2024-09-16)


### Bug Fixes

* do not allow drag by dropdown menu ([#187](https://github.com/gravity-ui/dashkit/issues/187)) ([eaf1038](https://github.com/gravity-ui/dashkit/commit/eaf10384c6c3a6d17003785bc186aa60cfb26482))

## [8.14.0](https://github.com/gravity-ui/dashkit/compare/v8.13.0...v8.14.0) (2024-09-13)


### Features

* added default react-grid-layout handlers ([#188](https://github.com/gravity-ui/dashkit/issues/188)) ([442a9ef](https://github.com/gravity-ui/dashkit/commit/442a9efb0e95949ee49a0ceec05f027ee12ec6c7))

## [8.13.0](https://github.com/gravity-ui/dashkit/compare/v8.12.1...v8.13.0) (2024-09-05)


### Features

* make newItemLayout optional in reflowLayout ([#185](https://github.com/gravity-ui/dashkit/issues/185)) ([4309e8e](https://github.com/gravity-ui/dashkit/commit/4309e8e389fdf9771f9bb39e7e6f387de269ea60))

## [8.12.1](https://github.com/gravity-ui/dashkit/compare/v8.12.0...v8.12.1) (2024-09-04)


### Bug Fixes

* save drag position between groups ([#183](https://github.com/gravity-ui/dashkit/issues/183)) ([084b7a3](https://github.com/gravity-ui/dashkit/commit/084b7a366633ff2775af441a6c53e02f862aa066))

## [8.12.0](https://github.com/gravity-ui/dashkit/compare/v8.11.0...v8.12.0) (2024-09-02)


### Features

* add item with grid reflow ([#180](https://github.com/gravity-ui/dashkit/issues/180)) ([aaa6a6d](https://github.com/gravity-ui/dashkit/commit/aaa6a6da5e814b55c3d36ee2495e4cd02338efb4))

## [8.11.0](https://github.com/gravity-ui/dashkit/compare/v8.10.2...v8.11.0) (2024-08-27)


### Features

* add all around resize handlers support ([#179](https://github.com/gravity-ui/dashkit/issues/179)) ([5fa3426](https://github.com/gravity-ui/dashkit/commit/5fa34260ffd46f8fb60ff62e94d7afef342882a5))

## [8.10.2](https://github.com/gravity-ui/dashkit/compare/v8.10.1...v8.10.2) (2024-08-22)


### Bug Fixes

* mobile onload callbacks ([#177](https://github.com/gravity-ui/dashkit/issues/177)) ([da6a713](https://github.com/gravity-ui/dashkit/commit/da6a71374ca1ab0e8df436db0dd57afcdb5f20bc))

## [8.10.1](https://github.com/gravity-ui/dashkit/compare/v8.10.0...v8.10.1) (2024-08-21)


### Bug Fixes

* correctly remove items and layout elements if they are desync ([#175](https://github.com/gravity-ui/dashkit/issues/175)) ([93b7278](https://github.com/gravity-ui/dashkit/commit/93b7278196d8f28ec5dd4f96337353291dcdba35))

## [8.10.0](https://github.com/gravity-ui/dashkit/compare/v8.9.1...v8.10.0) (2024-08-14)


### Features

* add mount and after render callbacks ([#172](https://github.com/gravity-ui/dashkit/issues/172)) ([2eaa1dc](https://github.com/gravity-ui/dashkit/commit/2eaa1dced6b3285e1458a292f31ad0a473f65437))

## [8.9.1](https://github.com/gravity-ui/dashkit/compare/v8.9.0...v8.9.1) (2024-08-05)


### Bug Fixes

* icons changed to uikit ([#170](https://github.com/gravity-ui/dashkit/issues/170)) ([4650e49](https://github.com/gravity-ui/dashkit/commit/4650e49a8eb825221874db8124ed48cb9a75e4ee))

## [8.9.0](https://github.com/gravity-ui/dashkit/compare/v8.8.1...v8.9.0) (2024-07-30)


### Features

* dnd between different groups ([#166](https://github.com/gravity-ui/dashkit/issues/166)) ([c0e21e4](https://github.com/gravity-ui/dashkit/commit/c0e21e405f8c01dbbce0bb937a32458a32d64e30))

## [8.8.1](https://github.com/gravity-ui/dashkit/compare/v8.8.0...v8.8.1) (2024-07-22)


### Bug Fixes

* removed undefined parent ([#165](https://github.com/gravity-ui/dashkit/issues/165)) ([0286e01](https://github.com/gravity-ui/dashkit/commit/0286e01e02c444480e347cb0af8c1f45f7202632))

## [8.8.0](https://github.com/gravity-ui/dashkit/compare/v8.7.2...v8.8.0) (2024-07-19)


### Features

* add context to render group method ([#163](https://github.com/gravity-ui/dashkit/issues/163)) ([76eaf01](https://github.com/gravity-ui/dashkit/commit/76eaf01adfec6368c28eb71abeb5f5baa26f474a))

## [8.7.2](https://github.com/gravity-ui/dashkit/compare/v8.7.1...v8.7.2) (2024-07-18)


### Bug Fixes

* fix for single dropdown menu ([#161](https://github.com/gravity-ui/dashkit/issues/161)) ([3cc4ffc](https://github.com/gravity-ui/dashkit/commit/3cc4ffc3100489bc1b554c022864867c66a24060))

## [8.7.1](https://github.com/gravity-ui/dashkit/compare/v8.7.0...v8.7.1) (2024-07-18)


### Bug Fixes

* fix shadow for rounded cornered single control ([#159](https://github.com/gravity-ui/dashkit/issues/159)) ([168584d](https://github.com/gravity-ui/dashkit/commit/168584d2386388ddf9a68e7d0acc47e6acb4d28d))

## [8.7.0](https://github.com/gravity-ui/dashkit/compare/v8.6.0...v8.7.0) (2024-07-18)


### Features

* moved overlay controls into separated context ([#157](https://github.com/gravity-ui/dashkit/issues/157)) ([29fca8c](https://github.com/gravity-ui/dashkit/commit/29fca8c160491bfd488d4f668d0e654aba2a7976))

## [8.6.0](https://github.com/gravity-ui/dashkit/compare/v8.5.0...v8.6.0) (2024-07-12)


### Features

* add horizontal-nowrap compactType ([#155](https://github.com/gravity-ui/dashkit/issues/155)) ([7f4e8f9](https://github.com/gravity-ui/dashkit/commit/7f4e8f91aa7f6f68644a7b234280bf4dfac88c52))

## [8.5.0](https://github.com/gravity-ui/dashkit/compare/v8.4.0...v8.5.0) (2024-07-04)


### Features

* group properties ([#152](https://github.com/gravity-ui/dashkit/issues/152)) ([ac39f67](https://github.com/gravity-ui/dashkit/commit/ac39f677a0131b3196e0d913c0952fa0eab1ee26))

## [8.4.0](https://github.com/gravity-ui/dashkit/compare/v8.3.0...v8.4.0) (2024-06-28)


### Features

* dashkit groups ([#150](https://github.com/gravity-ui/dashkit/issues/150)) ([641f008](https://github.com/gravity-ui/dashkit/commit/641f008674edacea8ceebd2eecb72b55bebc6534))

## [8.3.0](https://github.com/gravity-ui/dashkit/compare/v8.2.0...v8.3.0) (2024-06-11)


### Features

* support useStateAsInitial in getItemsParams ([#148](https://github.com/gravity-ui/dashkit/issues/148)) ([ede2db0](https://github.com/gravity-ui/dashkit/commit/ede2db0b219697016aafd4fed9a210f2b9c52fb4))

## [8.2.0](https://github.com/gravity-ui/dashkit/compare/v8.1.0...v8.2.0) (2024-05-21)


### Features

* drag n drop from action panel ([#114](https://github.com/gravity-ui/dashkit/issues/114)) ([1d2e44a](https://github.com/gravity-ui/dashkit/commit/1d2e44ae205eaf89e92c1401ab2de819e52417a7))

## [8.1.0](https://github.com/gravity-ui/dashkit/compare/v8.0.2...v8.1.0) (2024-04-19)


### Features

* focusable grid item ([#142](https://github.com/gravity-ui/dashkit/issues/142)) ([aa02ea1](https://github.com/gravity-ui/dashkit/commit/aa02ea1cfb6a4f750d6541e0eeb2dde2f72cf9fc))

## [8.0.2](https://github.com/gravity-ui/dashkit/compare/v8.0.1...v8.0.2) (2024-04-12)


### Bug Fixes

* add group_control to pluginBaseDL ([#140](https://github.com/gravity-ui/dashkit/issues/140)) ([6a41996](https://github.com/gravity-ui/dashkit/commit/6a4199698ee5c500e40ec32ca1881a552bd6cb71))

## [8.0.1](https://github.com/gravity-ui/dashkit/compare/v8.0.0...v8.0.1) (2024-04-12)


### Bug Fixes

* change types setting path to common one ([#138](https://github.com/gravity-ui/dashkit/issues/138)) ([d963f18](https://github.com/gravity-ui/dashkit/commit/d963f18cc68920c7ea1c20fd4e0f802f7715560d))

## [8.0.0](https://github.com/gravity-ui/dashkit/compare/v7.2.0...v8.0.0) (2024-04-12)


### ⚠ BREAKING CHANGES

* separated helpers export from ui ([#133](https://github.com/gravity-ui/dashkit/issues/133))

Functions and constants from `src/utils`, `src/shared` and `src/constants` are available for export from another endpoint `helpers`. 
For example, previously you could use:
```
import {transformParamsToActionParams} from '@gravity-ui/dashkit';
```
now you should use:
```
import {transformParamsToActionParams} from '@gravity-ui/dashkit/helpers';
```


### Features

* add attribute to plugin root element ([#135](https://github.com/gravity-ui/dashkit/issues/135)) ([d052702](https://github.com/gravity-ui/dashkit/commit/d052702b6e4b736fe2ac67c8488f3ec1951096fb))

## [7.2.0](https://github.com/gravity-ui/dashkit/compare/v7.1.1...v7.2.0) (2024-03-27)


### Features

* add copy context field for prepared copy item type ([#130](https://github.com/gravity-ui/dashkit/issues/130)) ([fad573e](https://github.com/gravity-ui/dashkit/commit/fad573e7fb02a5a1c3949a48d5e9d3de2617f560))

## [7.1.1](https://github.com/gravity-ui/dashkit/compare/v7.1.0...v7.1.1) (2024-03-15)


### Bug Fixes

* **react-grid-layout:** fix react-grid-layout type imports ([#125](https://github.com/gravity-ui/dashkit/issues/125)) ([2a051cf](https://github.com/gravity-ui/dashkit/commit/2a051cfc2f7b6698892ecc42eb185e5272aba2e2))

## [7.1.0](https://github.com/gravity-ui/dashkit/compare/v7.0.0...v7.1.0) (2024-03-07)


### Features

* support group in widget item ([#118](https://github.com/gravity-ui/dashkit/issues/118)) ([f480ee6](https://github.com/gravity-ui/dashkit/commit/f480ee69b7d1cebe3d7e889a6657114ec120e0ac))

## [7.0.0](https://github.com/gravity-ui/dashkit/compare/v6.8.0...v7.0.0) (2024-02-14)


### ⚠ BREAKING CHANGES

* move to uikit 6 ([#116](https://github.com/gravity-ui/dashkit/issues/116))
* remove internal usage of `i18n`, use `configure` from `uilit` instead

## [6.8.0](https://github.com/gravity-ui/dashkit/compare/v6.7.2...v6.8.0) (2024-02-01)


### Features

* add slide animation for ActionPanel ([#110](https://github.com/gravity-ui/dashkit/issues/110)) ([d7e9f9b](https://github.com/gravity-ui/dashkit/commit/d7e9f9b03f52494306d13cea3a1c1ffed92deab0))

## [6.7.2](https://github.com/gravity-ui/dashkit/compare/v6.7.1...v6.7.2) (2023-12-14)


### Bug Fixes

* filtering action params logic, add test ([#108](https://github.com/gravity-ui/dashkit/issues/108)) ([5deded9](https://github.com/gravity-ui/dashkit/commit/5deded96d51d38472c4edb9f0e6fedd75412cc32))

## [6.7.1](https://github.com/gravity-ui/dashkit/compare/v6.7.0...v6.7.1) (2023-12-12)


### Bug Fixes

* refact getItemsParams for action params ([#102](https://github.com/gravity-ui/dashkit/issues/102)) ([1fc1f75](https://github.com/gravity-ui/dashkit/commit/1fc1f7558b9234eb452346a9b64011b1fc059860))

## [6.7.0](https://github.com/gravity-ui/dashkit/compare/v6.6.1...v6.7.0) (2023-12-12)


### Features

* added options to plugin onStateAndParamsChange ([#105](https://github.com/gravity-ui/dashkit/issues/105)) ([67b574a](https://github.com/gravity-ui/dashkit/commit/67b574a5fc9a1c40cc2dcba66e8967be4d5dbca6))

## [6.6.1](https://github.com/gravity-ui/dashkit/compare/v6.6.0...v6.6.1) (2023-11-27)


### Bug Fixes

* add import type for prepare copied item fn args ([#100](https://github.com/gravity-ui/dashkit/issues/100)) ([6336510](https://github.com/gravity-ui/dashkit/commit/6336510ae5f66a83c7e8c53b674c87b9a14502fb))

## [6.6.0](https://github.com/gravity-ui/dashkit/compare/v6.5.1...v6.6.0) (2023-11-27)


### Features

* add prepare options cb on copy before adding to localStorage ([#98](https://github.com/gravity-ui/dashkit/issues/98)) ([b0ad064](https://github.com/gravity-ui/dashkit/commit/b0ad0647ba6d8e57739c506ebce1588c187be7f7))

## [6.5.1](https://github.com/gravity-ui/dashkit/compare/v6.5.0...v6.5.1) (2023-11-15)


### Bug Fixes

* touch tap to overlay controls ([#95](https://github.com/gravity-ui/dashkit/issues/95)) ([cdf5fbc](https://github.com/gravity-ui/dashkit/commit/cdf5fbc9b84c4bd5de67dcd2f1c529ee54a3c710))

## [6.5.0](https://github.com/gravity-ui/dashkit/compare/v6.4.0...v6.5.0) (2023-10-16)


### Features

* Removed react-grid-item css animation ([#91](https://github.com/gravity-ui/dashkit/issues/91)) ([b76b221](https://github.com/gravity-ui/dashkit/commit/b76b22181eaec7c5d1e09666321173c60c702aed))

## [6.4.0](https://github.com/gravity-ui/dashkit/compare/v6.3.0...v6.4.0) (2023-10-03)


### Features

* add experimental props _experimentDisableItemAnimation ([#88](https://github.com/gravity-ui/dashkit/issues/88)) ([d17f4dc](https://github.com/gravity-ui/dashkit/commit/d17f4dcc708cc377bdbb2356f7914d9a65a1f593))

## [6.3.0](https://github.com/gravity-ui/dashkit/compare/v6.2.1...v6.3.0) (2023-09-28)


### Features

* add qa attribute for action panel item ([#86](https://github.com/gravity-ui/dashkit/issues/86)) ([3a52024](https://github.com/gravity-ui/dashkit/commit/3a520249fabae2314a4ffe1df2e7cedfebc90dd9))

## [6.2.1](https://github.com/gravity-ui/dashkit/compare/v6.2.0...v6.2.1) (2023-09-21)


### Bug Fixes

* add fire storage event ([#84](https://github.com/gravity-ui/dashkit/issues/84)) ([130395a](https://github.com/gravity-ui/dashkit/commit/130395a465cf46dfb680e7d02cf6a65946e83600))

## [6.2.0](https://github.com/gravity-ui/dashkit/compare/v6.1.0...v6.2.0) (2023-09-20)


### Features

* **ActionPanel:** add ActionPanel component ([#82](https://github.com/gravity-ui/dashkit/issues/82)) ([b8cfe51](https://github.com/gravity-ui/dashkit/commit/b8cfe51af6c063ab802f9e0a3a344cb2d7866018))

## [6.1.0](https://github.com/gravity-ui/dashkit/compare/v6.0.0...v6.1.0) (2023-08-25)


### Features

* migrate to @bem-react/classname ([#79](https://github.com/gravity-ui/dashkit/issues/79)) ([bdfca24](https://github.com/gravity-ui/dashkit/commit/bdfca24fbb3359dbdc373314da9ab2992bacce7f))

## [6.0.0](https://github.com/gravity-ui/dashkit/compare/v5.6.2...v6.0.0) (2023-07-17)


### ⚠ BREAKING CHANGES

* up @gravity-ui/uikit to 5 version ([#74](https://github.com/gravity-ui/dashkit/issues/74))

## [5.6.2](https://github.com/gravity-ui/dashkit/compare/v5.6.1...v5.6.2) (2023-06-16)


### Bug Fixes

* **husky:** commit msg ([#62](https://github.com/gravity-ui/dashkit/issues/62)) ([3948520](https://github.com/gravity-ui/dashkit/commit/39485207bbffe26eff3302d2087631fb001978c7))

## [5.6.1](https://github.com/gravity-ui/dashkit/compare/v5.6.0...v5.6.1) (2023-06-15)


### Bug Fixes

* **react-grid-layout:** fixed react-grid-layout issue ([#59](https://github.com/gravity-ui/dashkit/issues/59)) ([bdb3f87](https://github.com/gravity-ui/dashkit/commit/bdb3f87731cf82b8267c913bb0010c65f7014018))

## [5.6.0](https://github.com/gravity-ui/dashkit/compare/v5.5.0...v5.6.0) (2023-04-18)


### Features

* add item state to overlay dropdown menu action handler ([#57](https://github.com/gravity-ui/dashkit/issues/57)) ([78b13fa](https://github.com/gravity-ui/dashkit/commit/78b13fa4107e94abd93c6e469a36840b61b6a10a))

## [5.5.0](https://github.com/gravity-ui/dashkit/compare/v5.4.0...v5.5.0) (2023-04-17)


### Features

* support all props from react-grid-layout ([#54](https://github.com/gravity-ui/dashkit/issues/54)) ([7e3d316](https://github.com/gravity-ui/dashkit/commit/7e3d316a4cc0fbbf24a23f52408c4fa10f69a4b5))

## [5.4.0](https://github.com/gravity-ui/dashkit/compare/v5.3.0...v5.4.0) (2023-04-13)


### Features

* add widget defaults ([#52](https://github.com/gravity-ui/dashkit/issues/52)) ([a6e512d](https://github.com/gravity-ui/dashkit/commit/a6e512d132e6c9f0fc93d63527f233656863831e))
* clear default actionParams ([#55](https://github.com/gravity-ui/dashkit/issues/55)) ([4184b82](https://github.com/gravity-ui/dashkit/commit/4184b828228c6faae21a9c9731fee544f7dd5362))

## [5.3.0](https://github.com/gravity-ui/dashkit/compare/v5.2.0...v5.3.0) (2023-04-06)


### Features

* add actionParams support ([#47](https://github.com/gravity-ui/dashkit/issues/47)) ([0c78ae2](https://github.com/gravity-ui/dashkit/commit/0c78ae2b96d9882ea27a7e7742d40728fadcfa84))

## [5.2.0](https://github.com/gravity-ui/dashkit/compare/v5.1.0...v5.2.0) (2023-03-27)


### Features

* add custom qa attribute for overlay controls ([#45](https://github.com/gravity-ui/dashkit/issues/45)) ([738ce14](https://github.com/gravity-ui/dashkit/commit/738ce14a7883a88d3096ed4c9bd21bcc16f3fd20))
* export OverlayControlItem type ([#50](https://github.com/gravity-ui/dashkit/issues/50)) ([a68cc5c](https://github.com/gravity-ui/dashkit/commit/a68cc5cb4e4470278220e18f79f9b82dc6a7cfba))

## [5.1.0](https://github.com/gravity-ui/dashkit/compare/v5.0.0...v5.1.0) (2023-02-09)


### Features

* generating a unique id for config ([#41](https://github.com/gravity-ui/dashkit/issues/41)) ([062c8d0](https://github.com/gravity-ui/dashkit/commit/062c8d015e334061fac193cf8c0a549a932e3a87))

## [5.0.0](https://github.com/gravity-ui/dashkit/compare/v4.1.0...v5.0.0) (2023-02-01)


### ⚠ BREAKING CHANGES

* up @gravity-ui/uikit to 4 version ([#39](https://github.com/gravity-ui/dashkit/issues/39))

### Features

* up @gravity-ui/uikit to 4 version ([#39](https://github.com/gravity-ui/dashkit/issues/39)) ([8b4c123](https://github.com/gravity-ui/dashkit/commit/8b4c123a69009918518d4c296af3c315f811afd9))

## [4.1.0](https://github.com/gravity-ui/dashkit/compare/v4.0.0...v4.1.0) (2023-01-31)


### Features

* remove preventDoubleCompact flag ([#37](https://github.com/gravity-ui/dashkit/issues/37)) ([9b95e61](https://github.com/gravity-ui/dashkit/commit/9b95e61b7939a9883fda832947e70728b8f66410))

## [4.0.0](https://github.com/gravity-ui/dashkit/compare/v3.5.0...v4.0.0) (2022-12-19)


### ⚠ BREAKING CHANGES

* rename types in plugin Text ([#33](https://github.com/gravity-ui/dashkit/issues/33))
* change grid item forward ref behavior

### Features

* rename types in plugin Text ([#33](https://github.com/gravity-ui/dashkit/issues/33)) ([c55917f](https://github.com/gravity-ui/dashkit/commit/c55917f918a4592c680e4e3bf3173fb53514b185))
* update react-grid-layout major release ([#31](https://github.com/gravity-ui/dashkit/issues/31)) ([e31ff70](https://github.com/gravity-ui/dashkit/commit/e31ff707f48038435a63d95ad34b8685c39fb1ba))

## [3.5.0](https://github.com/gravity-ui/dashkit/compare/v3.4.0...v3.5.0) (2022-12-19)


### Features

* export plugins ([#29](https://github.com/gravity-ui/dashkit/issues/29)) ([d589546](https://github.com/gravity-ui/dashkit/commit/d5895469e9917f4c5f43aaf5802b5d8a865bd185))

## [3.4.0](https://github.com/gravity-ui/dashkit/compare/v3.3.0...v3.4.0) (2022-11-16)


### Features

* delete _EXPERIMENTAL_memoContext props ([#27](https://github.com/gravity-ui/dashkit/issues/27)) ([c9d6b64](https://github.com/gravity-ui/dashkit/commit/c9d6b644e0235fd6d08d24090bb959c1fe112936))

## [3.3.0](https://github.com/gravity-ui/dashkit/compare/v3.2.0...v3.3.0) (2022-11-10)


### Features

* improve autoupdate reload logic ([#25](https://github.com/gravity-ui/dashkit/issues/25)) ([3060d92](https://github.com/gravity-ui/dashkit/commit/3060d921407d02f136d58ea1cbd3c272d9f3def7))

## [3.2.0](https://github.com/gravity-ui/dashkit/compare/v3.1.0...v3.2.0) (2022-10-27)


### Features

* add item params to edit menu item handler ([#22](https://github.com/gravity-ui/dashkit/issues/22)) ([f220322](https://github.com/gravity-ui/dashkit/commit/f2203224699a3b5ab3e9915ed236736009dfb27a))

## [3.1.0](https://github.com/gravity-ui/dashkit/compare/v3.0.2...v3.1.0) (2022-10-27)


### Features

* add experimental props for use memo context ([#21](https://github.com/gravity-ui/dashkit/issues/21)) ([b1fd5dd](https://github.com/gravity-ui/dashkit/commit/b1fd5ddfb212e4c1402244184f5e436896ef24d6))

## [3.0.2](https://github.com/gravity-ui/dashkit/compare/v3.0.1...v3.0.2) (2022-10-04)


### Bug Fixes

* i18n deps moved from peer to deps ([#19](https://github.com/gravity-ui/dashkit/issues/19)) ([d62e7fb](https://github.com/gravity-ui/dashkit/commit/d62e7fbc6caaaaea0d5623aae7572b7e59616b53))

## [3.0.1](https://github.com/gravity-ui/dashkit/compare/v3.0.0...v3.0.1) (2022-10-03)


### Bug Fixes

* move to gravity-ui org ([#17](https://github.com/gravity-ui/dashkit/issues/17)) ([6748e5f](https://github.com/gravity-ui/dashkit/commit/6748e5f51589dfa027ef69ef5d4d59abb13e9d79))

## [3.0.0](https://github.com/yandex-cloud/dashkit/compare/v2.0.1...v3.0.0) (2022-09-30)


### ⚠ BREAKING CHANGES

* migrate to gravity-ui deps and new i18n usage (#15)

### Features

* migrate to gravity-ui deps and new i18n usage ([#15](https://github.com/yandex-cloud/dashkit/issues/15)) ([1b4eeb1](https://github.com/yandex-cloud/dashkit/commit/1b4eeb1165b02f37af27d11958858ae571160194))

## [2.0.1](https://github.com/yandex-cloud/dashkit/compare/v2.0.0...v2.0.1) (2022-08-22)


### Bug Fixes

* downgrade dependent package ([#13](https://github.com/yandex-cloud/dashkit/issues/13)) ([d0a30d3](https://github.com/yandex-cloud/dashkit/commit/d0a30d3b0fbf3da6f1c82608a430f6a989b3cd3a))

## [2.0.0](https://github.com/yandex-cloud/dashkit/compare/v1.2.0...v2.0.0) (2022-08-11)


### ⚠ BREAKING CHANGES

* migrate to i18n 0.6.0 (#11)

### Features

* migrate to i18n 0.6.0 ([#11](https://github.com/yandex-cloud/dashkit/issues/11)) ([8cbdda6](https://github.com/yandex-cloud/dashkit/commit/8cbdda6d035411cb8f6b6c5d11f7949a997314f5))

## [1.2.0](https://github.com/yandex-cloud/dashkit/compare/v1.1.0...v1.2.0) (2022-08-08)


### Features

* add custom dropdown menu item filter in edit mode ([#8](https://github.com/yandex-cloud/dashkit/issues/8)) ([5c2824a](https://github.com/yandex-cloud/dashkit/commit/5c2824a4a9a25174eff69b2f0b7b04b74cf74e0c))

## [1.1.0](https://github.com/yandex-cloud/dashkit/compare/v1.0.0...v1.1.0) (2022-08-02)


### Features

* flag to prevent double height optimizer ([#6](https://github.com/yandex-cloud/dashkit/issues/6)) ([8503a59](https://github.com/yandex-cloud/dashkit/commit/8503a59293bdff0b69a28ffb171b96d0b2551c16))

## 1.0.0 (2022-07-15)


### Bug Fixes

* try publish ([#2](https://github.com/yandex-cloud/dashkit/issues/2)) ([a76fb55](https://github.com/yandex-cloud/dashkit/commit/a76fb5552e0f4697f3d889e03d9740fa8ad948d4))
