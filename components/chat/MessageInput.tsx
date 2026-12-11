/**
 * Message input component with send button and feelings/needs selector
 */

import Swirl from '@/assets/icons/Swirl';
import baseColors from '@/baseColors.config';
import { useChat } from '@/hooks/use-chat';
import { useVoiceInput } from '@/hooks/use-voice-input';
import { getFeelings, getNeeds, type Feeling, type Need } from '@/lib/api/chat';
import * as m from '@/src/paraglide/messages';
import { LinearGradient } from 'expo-linear-gradient';
import { Heart, Mic, Send } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Keyboard, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import GroupedFeelingsSelector from './GroupedFeelingsSelector';
import GroupedNeedsSelector from './GroupedNeedsSelector';

interface MessageInputProps {
  onSelectorStateChange?: (feelingSelectorVisible: boolean, needSelectorVisible: boolean) => void;
}

export default function MessageInput({ onSelectorStateChange }: MessageInputProps = {}) {
  const [text, setText] = useState('');
  const [feelings, setFeelings] = useState<Feeling[]>([]);
  const [needs, setNeeds] = useState<Need[]>([]);
  const [feelingSelectorVisible, setFeelingSelectorVisible] = useState(false);
  const [needSelectorVisible, setNeedSelectorVisible] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const { sendMessage, isSending } = useChat();
  const {
    isRecording,
    isTranscribing,
    error: voiceError,
    clearError: clearVoiceError,
    startRecording,
    stopAndTranscribe,
  } = useVoiceInput();
  const textInputRef = useRef<TextInput>(null);
  const recordingPulse = useRef(new Animated.Value(1)).current;

  // Pulse the red recording indicator while recording
  useEffect(() => {
    if (!isRecording) {
      recordingPulse.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(recordingPulse, { toValue: 0.25, duration: 600, useNativeDriver: true }),
        Animated.timing(recordingPulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [isRecording, recordingPulse]);

  // Handle keyboard show/hide using React Native's Keyboard API
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const handleKeyboardShow = (e: any) => {
      const height = e.endCoordinates?.height || 0;
      console.log('[MessageInput] Keyboard show:', {
        platform: Platform.OS,
        keyboardHeight: height,
        endCoordinates: e.endCoordinates,
      });
      setKeyboardHeight(height);
    };

    const handleKeyboardHide = () => {
      console.log('[MessageInput] Keyboard hide');
      setKeyboardHeight(0);
    };

    const showSubscription = Keyboard.addListener(showEvent, handleKeyboardShow);
    const hideSubscription = Keyboard.addListener(hideEvent, handleKeyboardHide);

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  // Load feelings and needs data
  useEffect(() => {
    const loadData = async () => {
      setIsLoadingData(true);
      try {
        const [feelingsData, needsData] = await Promise.all([
          getFeelings(),
          getNeeds()
        ]);
        setFeelings(feelingsData);
        setNeeds(needsData);
      } catch (error) {
        console.error('Failed to load feelings/needs:', error);
      } finally {
        setIsLoadingData(false);
      }
    };

    loadData();
  }, []);

  // Notify parent component when selector states change
  useEffect(() => {
    onSelectorStateChange?.(feelingSelectorVisible, needSelectorVisible);
  }, [feelingSelectorVisible, needSelectorVisible, onSelectorStateChange]);

  const handleSend = async () => {
    if (!text.trim() || isSending) return;

    const messageToSend = text.trim();
    setText(''); // Clear input immediately
    setFeelingSelectorVisible(false);
    setNeedSelectorVisible(false);

    await sendMessage(messageToSend);
  };

  const handleKeyPress = (e: any) => {
    // Send on Enter (without Shift) on web
    if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const addText = (textToAdd: string) => {
    const currentText = text;
    const cursorPosition = (textInputRef.current as any)?.selectionStart || currentText.length;

    // Add space before if needed
    let formattedText = textToAdd;
    if (cursorPosition > 0 && currentText[cursorPosition - 1] !== ' ') {
      formattedText = ' ' + textToAdd;
    }

    // Add space after if needed
    if (cursorPosition < currentText.length && currentText[cursorPosition] !== ' ') {
      formattedText = formattedText + ' ';
    }

    const newText = currentText.substring(0, cursorPosition) + formattedText + currentText.substring(cursorPosition);
    setText(newText);

    // Focus back to input
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 100);
  };

  const toggleFeelingSelector = useCallback(() => {
    setNeedSelectorVisible(false);
    setFeelingSelectorVisible(prev => !prev);
  }, []);

  const toggleNeedSelector = useCallback(() => {
    setFeelingSelectorVisible(false);
    setNeedSelectorVisible(prev => !prev);
  }, []);

  // Push-to-talk: hold the mic button to record, release to transcribe.
  // The transcript is placed into the input (not sent) so the user can review it.
  const handleMicPressIn = useCallback(() => {
    if (isTranscribing || isSending) return;
    startRecording();
  }, [isTranscribing, isSending, startRecording]);

  const handleMicPressOut = useCallback(async () => {
    if (!isRecording) return;
    const transcript = await stopAndTranscribe();
    if (transcript) {
      setText(transcript);
      // Focus the input so the user can review and send the transcript
      setTimeout(() => {
        textInputRef.current?.focus();
      }, 100);
    }
  }, [isRecording, stopAndTranscribe]);

  // Tab bar height constant (matches TabBar.tsx: height 70)
  const TAB_BAR_HEIGHT = 70;

  // Calculate bottom offset using tab bar height and keyboard height
  const bottomOffset = keyboardHeight > 0
    ? keyboardHeight + 0 // When keyboard is visible, position above keyboard
    : TAB_BAR_HEIGHT + 20; // When keyboard is hidden, sit above tab bar with padding

  // Log bottom offset whenever keyboardHeight changes
  useEffect(() => {
    console.log('[MessageInput] Bottom offset calculated:', {
      platform: Platform.OS,
      keyboardHeight,
      tabBarHeight: TAB_BAR_HEIGHT,
      bottomOffset,
      calculation: keyboardHeight > 0
        ? `keyboardHeight (${keyboardHeight}) + 16 = ${bottomOffset}`
        : `tabBar (${TAB_BAR_HEIGHT}) + 8 = ${bottomOffset}`,
    });
  }, [keyboardHeight, bottomOffset]);

  return (
    <View style={{

      position: 'absolute',
      bottom: bottomOffset,
      left: 16,
      right: 16,
      maxHeight: '65%',
    }}>
      <LinearGradient
        colors={[baseColors.background + '00', baseColors.background]}
        style={{
          position: 'absolute',
          bottom: -20,
          left: -20,
          right: -20,
          height: 50,
          zIndex: 1,
        }}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
      />
      <View
        style={{
          zIndex: 1000,
          backgroundColor: baseColors.background,
          boxShadow: '0 10px 10px 0 rgba(0, 0, 0, 0.06)',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          borderWidth: 0,
          borderColor: baseColors.background,
          borderRadius: 24,
          overflow: 'hidden',
        }}
      >
        <View style={{ backgroundColor: baseColors.offwhite + 'ee', borderTopLeftRadius: 24, borderTopRightRadius: 24, zIndex: 10, position: 'relative' }}>
          {/* Feelings Selector */}
          {feelingSelectorVisible && (
            <View className="max-h-40 border-b border-black/5">
              <GroupedFeelingsSelector
                feelings={feelings}
                onFeelingPress={addText}
                isLoading={isLoadingData}
                selectType="single"
                highlightSelection={false}
                prependText="+ "
              />
            </View>
          )}

          {/* Needs Selector */}
          {needSelectorVisible && (
            <View style={{ maxHeight: 160, borderBottomWidth: 1, borderBottomColor: 'rgba(0, 0, 0, 0.05)' }}>
              <GroupedNeedsSelector
                needs={needs}
                onNeedPress={addText}
                isLoading={isLoadingData}
              />
            </View>
          )}

          {/* Input Row */}
          <View style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between' }}>
            <TextInput
              ref={textInputRef}
              value={text}
              onChangeText={setText}
              onKeyPress={handleKeyPress}
              placeholder="Schreibe eine Nachricht..."
              placeholderTextColor="rgba(0, 0, 0, 0.5)"
              style={{
                fontSize: 16, // text-base
                lineHeight: 20, // Approximate line height for calculation
                borderWidth: 0,
                borderRadius: 18,
                width: '100%',
                textAlignVertical: 'top',
                textAlign: 'left',
                minHeight: 66,
                padding: 12,
              }}
              multiline
              numberOfLines={3}
              scrollEnabled={true}
              maxLength={2000}
              editable={!isSending}
              returnKeyType="send"
              blurOnSubmit={false}
              onSubmitEditing={handleSend}
            />
          </View>

          {/* Voice status line: recording / transcribing / error */}
          {(isRecording || isTranscribing || voiceError) && (
            <View className="flex-row items-center px-3 pb-1 gap-1.5">
              {isRecording && (
                <Animated.View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: '#E5484D',
                    opacity: recordingPulse,
                  }}
                />
              )}
              {isTranscribing && <ActivityIndicator size="small" />}
              <Text
                className="text-xs flex-shrink"
                style={{ color: voiceError ? '#E5484D' : 'rgba(0, 0, 0, 0.6)' }}
                onPress={voiceError ? clearVoiceError : undefined}
              >
                {voiceError ?? (isRecording ? m.voice_recording() : m.voice_transcribing())}
              </Text>
            </View>
          )}

          {/* Action Buttons */}
          <View className="flex-row px-3 pb-2 gap-3 justify-between w-full">
            <View className="flex-row gap-2 items-center">
              <TouchableOpacity
                onPress={toggleFeelingSelector}
                className={`flex-row items-center gap-1.5 rounded-full pl-1 pr-3 py-1 border border-black/5 ${feelingSelectorVisible
                  ? 'bg-black/5 shadow-inner'
                  : 'bg-white shadow-sm shadow-black/20'
                  }`}
                disabled={isLoadingData}
              >
                <View className="rounded-full justify-center items-center size-5" style={{ backgroundColor: feelingSelectorVisible ? baseColors.white : baseColors.forest + '33' }}>
                  <Heart
                    size={14} color='transparent' fill={feelingSelectorVisible ? baseColors.lilac : baseColors.forest + '33'}
                  />
                </View>
                <Text className={`text-sm font-medium`}>
                  Gefühle
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={toggleNeedSelector}
                className={`flex-row items-center gap-1.5 rounded-full pl-1 pr-3 py-1 border border-black/5 ${needSelectorVisible
                  ? 'bg-black/5 shadow-inner'
                  : 'bg-white shadow-sm shadow-black/20'
                  }`}
                disabled={isLoadingData}
              >
                <View className="rounded-full justify-center items-center size-5" style={{ backgroundColor: needSelectorVisible ? baseColors.white : baseColors.forest + '33' }}>
                  <Swirl
                    size={12} color={needSelectorVisible ? baseColors.forest : baseColors.forest + '55'}
                  />
                </View>
                <Text className={`text-sm font-medium`}>
                  Bedürfnisse
                </Text>
              </TouchableOpacity>

            </View>
            <View className="flex-row items-center gap-2">
              {/* Push-to-talk mic button */}
              <TouchableOpacity
                onPressIn={handleMicPressIn}
                onPressOut={handleMicPressOut}
                disabled={isTranscribing || isSending}
                className="rounded-full size-10 justify-center items-center shadow-md shadow-black/10 border border-black/5"
                style={{
                  backgroundColor: isRecording ? '#E5484D' : baseColors.white,
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={m.voice_holdToTalk()}
              >
                {isTranscribing ? (
                  <ActivityIndicator size="small" color={baseColors.forest} />
                ) : (
                  <Mic size={18} color={isRecording ? '#ffffff' : baseColors.forest} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSend}
                disabled={isSending || isRecording || isTranscribing || !text.trim()}
                className="rounded-3xl size-10 justify-center items-center shadow-md shadow-black/10"
                style={{
                  backgroundColor: isSending || isRecording || isTranscribing || !text.trim()
                    ? baseColors.forest + '33'
                    : `${baseColors.forest}`
                }}
                activeOpacity={0.7}
              >
                {isSending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Send size={16} color={isSending || !text.trim() ? "#ffffff" : "#ffffff"} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

