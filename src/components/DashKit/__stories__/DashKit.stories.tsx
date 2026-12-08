import React from 'react';

import type {Meta, StoryFn} from '@storybook/react';

import {DashKit, DashKitProps} from '../DashKit';

import {CssApiShowcase} from './CssApiShowcase';
import {DashKitDnDShowcase} from './DashKitDnDShowcase';
import {DashKitGroupsShowcase} from './DashKitGroupsShowcase';
import {DashKitShowcase} from './DashKitShowcase';
import {DEFAULT_DASHKIT_ARGS} from './setup';

export default {
    title: 'Components/DashKit',
    component: DashKit,
    args: DEFAULT_DASHKIT_ARGS,
} satisfies Meta;

export const Default: StoryFn<DashKitProps> = (args) => <DashKit {...args} />;
export const Showcase: StoryFn = () => <DashKitShowcase Renderer={DashKit} />;
export const Customization: StoryFn = () => <CssApiShowcase Renderer={DashKit} />;
export const DragNDrop: StoryFn = () => <DashKitDnDShowcase Renderer={DashKit} />;
export const Groups: StoryFn = () => <DashKitGroupsShowcase Renderer={DashKit} />;
