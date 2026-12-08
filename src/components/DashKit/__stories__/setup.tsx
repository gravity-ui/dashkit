import React from 'react';

import pluginText, {PluginTextProps} from '../../../plugins/Text/Text';
import pluginTitle from '../../../plugins/Title/Title';
import {cn} from '../../../utils/cn';
import {DashKit, DashKitProps} from '../DashKit';

import {getConfig} from './utils';

import './DashKit.stories.scss';

const b = cn('stories-dashkit');

// window.initialized helps to prevent registration of a plugin that is already registered

const getInitialized = () => {
    // @ts-expect-error
    return (window && window.initialized) ?? false;
};

const setInitialized = (value: boolean) => {
    if (window) {
        // @ts-expect-error
        window.initialized = value;
    }
};

if (!getInitialized()) {
    DashKit.registerPlugins(
        pluginTitle,
        pluginText.setSettings({
            apiHandler: ({text}) => Promise.resolve({result: text}),
        }),
    );

    const customPlugin = {
        type: 'custom',
        defaultLayout: {
            w: 20,
            h: 20,
        },
        renderer: function CustomPlugin(props: PluginTextProps) {
            return (
                <div className={b('custom-plugin')}>
                    <div className={b('custom-plugin-container')}>
                        <div className={b('custom-plugin-text')}>
                            {props.data.text ?? 'Custom widget'}
                        </div>
                    </div>
                </div>
            );
        },
    };

    DashKit.registerPlugins(customPlugin);
    DashKit.reloadPlugins({
        ...customPlugin,
        defaultLayout: {
            w: 10,
            h: 10,
        },
    });

    DashKit.setSettings({
        gridLayout: {margin: [8, 8]},
    });

    setInitialized(true);
}

export const DEFAULT_DASHKIT_ARGS: DashKitProps = {
    config: getConfig(),
    editMode: true,
};
