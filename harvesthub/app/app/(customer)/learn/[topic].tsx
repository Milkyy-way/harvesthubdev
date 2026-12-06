import { useLocalSearchParams } from 'expo-router';
import { HowItWorksPage } from '../../../components/learn/HowItWorksPage';

// How group deals (/learn/deals) and neighborhood pods (/learn/pods) work.
export default function CustomerLearnScreen() {
  const { topic } = useLocalSearchParams<{ topic: string }>();
  return <HowItWorksPage audience="customer" topic={topic} />;
}
